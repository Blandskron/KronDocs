"""Identity verification layer supporting exclusive AUTH_PROVIDER=legacy|kroniam (ADR-008)."""

from __future__ import annotations

import base64
from collections import OrderedDict
from dataclasses import dataclass, field
import hashlib
import json
import logging
from pathlib import Path
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from uuid import uuid4

from fastapi import Depends, Header, HTTPException, Request, status
import jwt
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config.settings import Settings, get_settings

logger = logging.getLogger("app.security")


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
    auth_provider: str = "legacy"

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

    def __init__(self, ttl_seconds: int = 30, max_entries: int = 1024) -> None:
        self._ttl = max(0, ttl_seconds)
        self._max_entries = max(16, max_entries)
        self._lock = threading.Lock()
        self._store: OrderedDict[str, tuple[float, dict]] = OrderedDict()

    @staticmethod
    def _hash_token(token: str) -> str:
        return hashlib.sha256(token.encode("utf-8")).hexdigest()

    def get(self, token: str) -> dict | None:
        if self._ttl <= 0:
            return None
        key = self._hash_token(token)
        now = time.monotonic()
        with self._lock:
            entry = self._store.get(key)
            if entry is None:
                return None
            expires_at, payload = entry
            if now >= expires_at:
                self._store.pop(key, None)
                return None
            self._store.move_to_end(key)
            return dict(payload)

    def put(self, token: str, payload: dict) -> None:
        if self._ttl <= 0:
            return
        key = self._hash_token(token)
        exp = payload.get("exp")
        ttl = float(self._ttl)
        if isinstance(exp, (int, float)):
            remaining = float(exp) - time.time()
            if remaining <= 0:
                return
            ttl = min(ttl, remaining)
        expires_at = time.monotonic() + ttl
        with self._lock:
            self._store[key] = (expires_at, dict(payload))
            self._store.move_to_end(key)
            while len(self._store) > self._max_entries:
                self._store.popitem(last=False)

    def clear(self) -> None:
        with self._lock:
            self._store.clear()


_introspection_cache = _BoundedIntrospectionCache()


def _extract_bearer_token(authorization: str | None) -> str:
    if not authorization:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authorization header missing.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    parts = authorization.strip().split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer" or not parts[1].strip():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Authorization header format.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return parts[1].strip()


def _load_public_key(path_str: str) -> str | None:
    if not path_str:
        return None
    path = Path(path_str)
    if not path.is_file():
        return None
    try:
        return path.read_text(encoding="utf-8")
    except OSError:
        return None


def _load_memberships(session: Session, principal_id: str) -> list[TenantMembershipContext]:
    rows = session.execute(
        text(
            """
            SELECT tm.tenant_id, tm.role, tm.area_id, tm.status
            FROM public.tenant_memberships tm
            JOIN public.tenants t ON t.tenant_id = tm.tenant_id
            WHERE tm.user_id = :principal_id
              AND tm.status = 'ACTIVE'
              AND t.status = 'ACTIVE'
            ORDER BY tm.created_at ASC
            """
        ),
        {"principal_id": principal_id},
    ).mappings().all()
    return [
        TenantMembershipContext(
            tenant_id=str(row["tenant_id"]),
            role=str(row["role"]),
            area_id=str(row["area_id"]) if row["area_id"] else None,
            status=str(row["status"]),
        )
        for row in rows
    ]


def _verify_legacy_token(token: str, settings: Settings, session: Session) -> PrincipalContext:
    public_key = _load_public_key(settings.auth_jwt_public_key_path)
    if public_key:
        try:
            jwt.decode(
                token,
                public_key,
                algorithms=[settings.auth_jwt_algorithm],
                options={"verify_aud": False},
            )
        except jwt.PyJWTError:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired token.",
                headers={"WWW-Authenticate": "Bearer"},
            ) from None

    req = urllib.request.Request(
        settings.auth_identity_url,
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/json",
        },
        method="GET",
    )
    try:
        with urllib.request.urlopen(req, timeout=settings.auth_http_timeout_seconds) as resp:
            if resp.status != 200:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Authentication failed.",
                )
            body = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        if exc.code in (401, 403):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or revoked session.",
                headers={"WWW-Authenticate": "Bearer"},
            ) from None
        logger.warning("Legacy auth identity check returned HTTP %s", exc.code)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Identity provider unavailable.",
        ) from None
    except (OSError, json.JSONDecodeError):
        logger.warning("Legacy auth identity check failed due to network/parse error")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Identity provider unavailable.",
        ) from None

    principal_id = str(body.get("id") or "").strip()
    if not principal_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Identity response missing subject.",
        )

    memberships = _load_memberships(session, principal_id)
    active_tenant_id = body.get("active_tenant_id")
    if active_tenant_id is not None:
        active_tenant_id = str(active_tenant_id).strip() or None
    if not active_tenant_id and memberships:
        active_tenant_id = memberships[0].tenant_id

    active_role = body.get("active_role")
    if active_role is not None:
        active_role = str(active_role).strip() or None
    if not active_role and active_tenant_id:
        for membership in memberships:
            if membership.tenant_id == active_tenant_id:
                active_role = membership.role
                break

    display_name = " ".join(
        part for part in (str(body.get("first_name") or "").strip(), str(body.get("last_name") or "").strip()) if part
    ) or str(body.get("username") or "").strip()

    return PrincipalContext(
        principal_id=principal_id,
        email=str(body.get("email") or "").strip(),
        display_name=display_name,
        is_platform_admin=bool(body.get("is_superuser")),
        active_tenant_id=active_tenant_id,
        active_role=active_role,
        memberships=tuple(memberships),
        auth_provider="legacy",
    )


def _read_kroniam_client_secret(settings: Settings) -> str:
    if settings.kroniam_client_secret.strip():
        return settings.kroniam_client_secret.strip()
    secret_file = settings.kroniam_client_secret_file.strip()
    if secret_file:
        path = Path(secret_file)
        try:
            if path.is_file():
                return path.read_text(encoding="utf-8").strip()
        except OSError:
            return ""
    return ""


def _audience_matches(aud_claim: object, expected_audience: str) -> bool:
    if not expected_audience:
        return True
    if isinstance(aud_claim, str):
        return aud_claim == expected_audience
    if isinstance(aud_claim, list):
        return expected_audience in aud_claim
    return False


def _introspect_kroniam_token(token: str, settings: Settings) -> dict:
    cached = _introspection_cache.get(token)
    if cached is not None:
        return cached

    introspect_url = settings.resolved_kroniam_introspect_url()
    client_id = settings.kroniam_client_id.strip()
    client_secret = _read_kroniam_client_secret(settings)
    if not introspect_url or not client_id or not client_secret:
        logger.error("KronIAM introspection is not fully configured.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="KronIAM verification is not configured.",
        )

    basic_token = base64.b64encode(f"{client_id}:{client_secret}".encode("utf-8")).decode("ascii")
    form_data = urllib.parse.urlencode({"token": token}).encode("utf-8")
    req = urllib.request.Request(
        introspect_url,
        data=form_data,
        headers={
            "Authorization": f"Basic {basic_token}",
            "Content-Type": "application/x-www-form-urlencoded",
            "Accept": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=settings.auth_http_timeout_seconds) as resp:
            if resp.status != 200:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Identity introspection failed.",
                )
            payload = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        if exc.code in (401, 403):
            logger.error("KronIAM introspection client credentials rejected (HTTP %s)", exc.code)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Identity provider unavailable.",
        ) from None
    except (OSError, json.JSONDecodeError):
        logger.warning("KronIAM introspection network/parse error")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Identity provider unavailable.",
        ) from None

    if not isinstance(payload, dict) or not payload.get("active"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token is inactive or revoked.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    expected_issuer = settings.kroniam_issuer.strip().rstrip("/")
    token_issuer = str(payload.get("iss") or "").strip().rstrip("/")
    if expected_issuer and token_issuer != expected_issuer:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token issuer mismatch.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not _audience_matches(payload.get("aud"), settings.kroniam_audience.strip()):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token audience mismatch.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    _introspection_cache.put(token, payload)
    return payload


def _resolve_or_provision_principal(session: Session, issuer: str, claims: dict) -> dict:
    sub = str(claims.get("sub") or "").strip()
    if not sub:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token missing subject claim.",
        )

    row = session.execute(
        text(
            """
            SELECT principal_id, email, display_name, status, is_platform_admin
            FROM public.workspace_principals
            WHERE external_issuer = :issuer AND external_sub = :sub
            """
        ),
        {"issuer": issuer, "sub": sub},
    ).mappings().first()

    if row is not None:
        if row["status"] != "ACTIVE":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Account is suspended or disabled.",
            )
        return dict(row)

    email = str(claims.get("email") or "").strip()
    display_name = str(claims.get("name") or claims.get("preferred_username") or email).strip()
    roles = claims.get("roles") if isinstance(claims.get("roles"), list) else []
    is_platform_admin = any(str(role).strip().lower() == "superadmin" for role in roles)

    new_principal_id = str(uuid4())
    inserted = session.execute(
        text(
            """
            INSERT INTO public.workspace_principals (
                principal_id, external_issuer, external_sub, email, display_name, status, is_platform_admin
            )
            VALUES (
                :principal_id, :issuer, :sub, :email, :display_name, 'ACTIVE', :is_platform_admin
            )
            ON CONFLICT (external_issuer, external_sub)
            WHERE external_issuer IS NOT NULL AND external_sub IS NOT NULL
            DO UPDATE SET
                email = CASE WHEN EXCLUDED.email <> '' THEN EXCLUDED.email ELSE public.workspace_principals.email END,
                display_name = CASE WHEN EXCLUDED.display_name <> '' THEN EXCLUDED.display_name ELSE public.workspace_principals.display_name END
            RETURNING principal_id, email, display_name, status, is_platform_admin
            """
        ),
        {
            "principal_id": new_principal_id,
            "issuer": issuer,
            "sub": sub,
            "email": email,
            "display_name": display_name,
            "is_platform_admin": is_platform_admin,
        },
    ).mappings().one()
    session.commit()

    if inserted["status"] != "ACTIVE":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is suspended or disabled.",
        )
    return dict(inserted)


def _verify_kroniam_token(token: str, settings: Settings, session: Session) -> PrincipalContext:
    claims = _introspect_kroniam_token(token, settings)
    issuer = str(claims.get("iss") or settings.kroniam_issuer).strip().rstrip("/")
    principal = _resolve_or_provision_principal(session, issuer, claims)
    principal_id = str(principal["principal_id"])
    memberships = _load_memberships(session, principal_id)

    active_tenant_id = memberships[0].tenant_id if memberships else None
    active_role = memberships[0].role if memberships else None

    external_org_id = str(claims.get("organization") or claims.get("org_id") or "").strip()
    if external_org_id:
        mapped = session.execute(
            text("SELECT tenant_id FROM public.tenants WHERE external_org_id = :org_id AND status = 'ACTIVE'"),
            {"org_id": external_org_id},
        ).first()
        if mapped is not None:
            active_tenant_id = str(mapped[0])
            for m in memberships:
                if m.tenant_id == active_tenant_id:
                    active_role = m.role
                    break

    return PrincipalContext(
        principal_id=principal_id,
        email=str(principal["email"] or ""),
        display_name=str(principal["display_name"] or ""),
        is_platform_admin=bool(principal["is_platform_admin"]),
        active_tenant_id=active_tenant_id,
        active_role=active_role,
        memberships=tuple(memberships),
        auth_provider="kroniam",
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
    token = _extract_bearer_token(authorization)
    if settings.auth_provider == "kroniam":
        return _verify_kroniam_token(token, settings, session)
    return _verify_legacy_token(token, settings, session)
