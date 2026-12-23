"""KronIAM authenticates; KronDocs decides access from its own principals and memberships (ADR-008)."""

from __future__ import annotations

from collections import OrderedDict
from dataclasses import dataclass, field
import hashlib
import json
import threading
import time
from uuid import uuid4

from fastapi import Depends, Header, HTTPException, Request, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import kroniam
from app.config.settings import Settings, get_settings


@dataclass(frozen=True)
class TenantMembershipContext:
    tenant_id: str
    role: str
    area_id: str | None = None
    status: str = "ACTIVE"


@dataclass(frozen=True)
class PrincipalContext:
    principal_id: str
    email: str = ""
    display_name: str = ""
    is_platform_admin: bool = False
    active_tenant_id: str | None = None
    active_role: str | None = None
    memberships: tuple[TenantMembershipContext, ...] = field(default_factory=tuple)

    @property
    def tenant_admin_ids(self) -> list[str]:
        return [
            m.tenant_id
            for m in self.memberships
            if m.status == "ACTIVE" and m.role == "TENANT_ADMIN"
        ]

    def can_manage_ai_settings(self, tenant_id: str) -> bool:
        if self.is_platform_admin:
            return True
        return tenant_id in self.tenant_admin_ids


class _BoundedIntrospectionCache:
    """Thread-safe bounded TTL cache keyed by SHA-256(token) — never stores raw tokens."""

    def __init__(self, max_entries: int = 1024) -> None:
        self._max_entries = max(16, max_entries)
        self._lock = threading.Lock()
        self._store: OrderedDict[str, tuple[float, dict]] = OrderedDict()

    @staticmethod
    def _hash_token(token: str) -> str:
        return hashlib.sha256(token.encode("utf-8")).hexdigest()

    def get(self, token: str) -> dict | None:
        key = self._hash_token(token)
        with self._lock:
            entry = self._store.get(key)
            if entry is None:
                return None
            expires_at, payload = entry
            if time.monotonic() >= expires_at:
                self._store.pop(key, None)
                return None
            self._store.move_to_end(key)
            return dict(payload)

    def put(self, token: str, payload: dict, ttl_seconds: float) -> None:
        ttl = min(float(ttl_seconds), float(payload["exp"]) - time.time())
        if ttl <= 0:
            return
        key = self._hash_token(token)
        with self._lock:
            self._store[key] = (time.monotonic() + ttl, dict(payload))
            self._store.move_to_end(key)
            while len(self._store) > self._max_entries:
                self._store.popitem(last=False)

    def clear(self) -> None:
        with self._lock:
            self._store.clear()


_introspection_cache = _BoundedIntrospectionCache()


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED, detail=detail, headers={"WWW-Authenticate": "Bearer"}
    )


def _extract_bearer_token(authorization: str | None) -> str:
    if not authorization:
        raise _unauthorized("Authorization header missing.")
    parts = authorization.strip().split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer" or not parts[1].strip():
        raise _unauthorized("Invalid Authorization header format.")
    return parts[1].strip()


def _audience_matches(aud_claim: object, expected_audience: str) -> bool:
    if isinstance(aud_claim, str):
        return aud_claim == expected_audience
    if isinstance(aud_claim, list):
        return expected_audience in aud_claim
    return False


def verify_token(token: str, settings: Settings) -> dict:
    issuer, audience = settings.kroniam_issuer.strip(), settings.kroniam_audience.strip()
    if not issuer or not audience:
        raise kroniam.unavailable("Missing KronIAM issuer or audience.")
    cache_key = json.dumps([issuer, audience, token])
    cached = _introspection_cache.get(cache_key)
    if cached is not None:
        return cached

    payload = kroniam.introspect(token, settings)
    if payload.get("active") is not True:
        raise _unauthorized("Inactive token.")
    exp = payload.get("exp")
    if (
        payload.get("iss") != issuer
        or not _audience_matches(payload.get("aud"), audience)
        or any(not isinstance(payload.get(k), str) or not payload[k].strip() for k in ("sub", "organization"))
        or isinstance(exp, bool) or not isinstance(exp, (int, float)) or not exp > time.time()
    ):
        raise _unauthorized("Invalid token claims.")

    claims = {key: payload[key] for key in ("iss", "sub", "organization", "exp")}
    _introspection_cache.put(cache_key, claims, settings.kroniam_introspect_cache_ttl_seconds)
    return claims


_PRINCIPAL_COLUMNS = "principal_id, email, display_name, status, is_platform_admin"


def _resolve_principal(session: Session, token: str, claims: dict, settings: Settings) -> dict:
    identity = {"issuer": claims["iss"], "sub": claims["sub"]}
    row = session.execute(
        text(f"""
            SELECT {_PRINCIPAL_COLUMNS},
                   updated_at < NOW() - CASE WHEN email = '' THEN INTERVAL '1 minute' ELSE INTERVAL '1 day' END AS stale
            FROM public.workspace_principals
            WHERE external_issuer = :issuer AND external_sub = :sub
        """),
        identity,
    ).mappings().first()
    if row is None or row["stale"]:
        # End the read before the network call: no transaction stays open while KronIAM answers.
        session.commit()
        person = kroniam.userinfo(token, claims["sub"], settings)
        # Also touches updated_at when KronIAM returned nothing, so the next attempt waits.
        row = session.execute(
            text(f"""
                INSERT INTO public.workspace_principals AS wp
                    (principal_id, external_issuer, external_sub, email, display_name)
                VALUES (:principal_id, :issuer, :sub, :email, :name)
                ON CONFLICT (external_issuer, external_sub)
                WHERE external_issuer IS NOT NULL AND external_sub IS NOT NULL
                DO UPDATE SET
                    email = COALESCE(NULLIF(EXCLUDED.email, ''), wp.email),
                    display_name = COALESCE(NULLIF(EXCLUDED.display_name, ''), wp.display_name)
                RETURNING {_PRINCIPAL_COLUMNS}
            """),
            {
                **identity,
                "principal_id": str(uuid4()),
                "email": person.get("email", ""),
                "name": person.get("name") or person.get("email", ""),
            },
        ).mappings().one()
        session.commit()
    if row["status"] != "ACTIVE":
        raise HTTPException(status_code=403, detail="Tu cuenta está suspendida en KronDocs.")
    return dict(row)


def _find_tenant(session: Session, organization: str) -> dict | None:
    return session.execute(
        text("SELECT tenant_id, status FROM public.tenants WHERE external_org_id = :org"), {"org": organization}
    ).mappings().first()


def _find_membership(session: Session, tenant_id: str, principal_id: str) -> dict | None:
    return session.execute(
        text("""
            SELECT tenant_id, role, area_id, status FROM public.tenant_memberships
            WHERE tenant_id = :tenant AND user_id = :principal
        """),
        {"tenant": tenant_id, "principal": principal_id},
    ).mappings().first()


def _audit(session: Session, action: str, tenant_id: str, principal_id: str, **metadata: object) -> None:
    from app.domain.audit import record_audit_log

    record_audit_log(
        session, action=action, resource_type="tenant_membership", resource_id=principal_id,
        actor_user_id=principal_id, target_user_id=principal_id, tenant_id=tenant_id, metadata=metadata,
    )


def _bootstrap_first_admin(session: Session, principal: dict, claims: dict, settings: Settings) -> bool:
    """The configured email becomes platform admin once, only while this issuer has none."""
    expected = settings.initial_admin_email.strip().casefold()
    if not expected or str(principal["email"]).strip().casefold() != expected:
        return False
    session.execute(text("SELECT pg_advisory_xact_lock(hashtextextended('krondocs.first_admin', 0))"))
    if session.execute(
        text("""
            SELECT 1 FROM public.workspace_principals
            WHERE is_platform_admin AND status = 'ACTIVE' AND external_issuer = :issuer LIMIT 1
        """),
        {"issuer": claims["iss"]},
    ).first() is not None:
        session.commit()
        return False

    principal_id = str(principal["principal_id"])
    session.execute(
        text("UPDATE public.workspace_principals SET is_platform_admin = TRUE WHERE principal_id = :id"),
        {"id": principal_id},
    )
    tenant = _find_tenant(session, claims["organization"])
    tenant_id = str(tenant["tenant_id"]) if tenant else str(uuid4())
    if tenant is None:
        session.execute(
            text("""
                INSERT INTO public.tenants (tenant_id, name, status, created_by_user_id, external_org_id)
                VALUES (:tenant, :name, 'ACTIVE', :actor, :org)
            """),
            {
                "tenant": tenant_id, "name": settings.initial_tenant_name.strip(),
                "actor": principal_id, "org": claims["organization"],
            },
        )
    session.execute(
        text("""
            INSERT INTO public.tenant_memberships (tenant_id, user_id, role, status, created_by_user_id)
            VALUES (:tenant, :principal, 'TENANT_ADMIN', 'ACTIVE', :principal)
            ON CONFLICT (tenant_id, user_id) DO UPDATE SET role = 'TENANT_ADMIN', status = 'ACTIVE'
        """),
        {"tenant": tenant_id, "principal": principal_id},
    )
    _audit(session, "platform_admin_bootstrapped", tenant_id, principal_id, role="TENANT_ADMIN")
    session.commit()
    return True


def _request_membership(session: Session, tenant_id: str, principal_id: str) -> None:
    created = session.execute(
        text("""
            INSERT INTO public.tenant_memberships (tenant_id, user_id, role, status)
            VALUES (:tenant, :principal, 'USER', 'PENDING')
            ON CONFLICT (tenant_id, user_id) DO NOTHING RETURNING membership_id
        """),
        {"tenant": tenant_id, "principal": principal_id},
    ).first()
    if created is not None:
        _audit(session, "tenant_membership_requested", tenant_id, principal_id, status="PENDING")
    session.commit()


def resolve_principal(token: str, settings: Settings, session: Session) -> PrincipalContext:
    claims = verify_token(token, settings)
    principal = _resolve_principal(session, token, claims, settings)
    principal_id = str(principal["principal_id"])
    platform_admin = bool(principal["is_platform_admin"]) or _bootstrap_first_admin(
        session, principal, claims, settings
    )

    tenant = _find_tenant(session, claims["organization"])
    active_tenant = str(tenant["tenant_id"]) if tenant and tenant["status"] == "ACTIVE" else None
    membership = _find_membership(session, active_tenant, principal_id) if active_tenant else None
    if not platform_admin:
        if active_tenant is None:
            raise HTTPException(status_code=403, detail="Tu organización no tiene un espacio activo en KronDocs.")
        if membership is None:
            _request_membership(session, active_tenant, principal_id)
        if membership is None or membership["status"] == "PENDING":
            raise HTTPException(
                status_code=403, detail="Tu acceso a este espacio está pendiente de aprobación por un administrador."
            )
        if membership["status"] != "ACTIVE":
            raise HTTPException(status_code=403, detail="Tu acceso a este espacio está desactivado.")

    memberships: tuple[TenantMembershipContext, ...] = ()
    if membership is not None and membership["status"] == "ACTIVE":
        memberships = (TenantMembershipContext(
            tenant_id=active_tenant,
            role=str(membership["role"]),
            area_id=str(membership["area_id"]) if membership["area_id"] else None,
        ),)
    return PrincipalContext(
        principal_id=principal_id,
        email=str(principal["email"] or ""),
        display_name=str(principal["display_name"] or ""),
        is_platform_admin=platform_admin,
        active_tenant_id=active_tenant,
        active_role=memberships[0].role if memberships else "SUPERADMIN",
        memberships=memberships,
    )


def get_db_session(request: Request):
    database = request.app.state.database
    with database.session() as session:
        yield session


def get_current_principal(
    authorization: str | None = Header(default=None),
    settings: Settings = Depends(get_settings),
    session: Session = Depends(get_db_session),
) -> PrincipalContext:
    return resolve_principal(_extract_bearer_token(authorization), settings, session)
