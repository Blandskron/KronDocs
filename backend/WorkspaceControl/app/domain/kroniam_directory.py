"""KronIAM >= 0.4.0.dev1 organization sync and member directory client (KIAM-F4-T02 / KIAM-F4-T03)."""

from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Any
import urllib.error
import urllib.parse
import urllib.request
from uuid import uuid4

from fastapi import HTTPException, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config.security import PrincipalContext
from app.config.settings import Settings
from app.domain.audit import record_audit_log

logger = logging.getLogger("app.kroniam_directory")


def _read_client_secret(settings: Settings) -> str:
    if settings.kroniam_client_secret.strip():
        return settings.kroniam_client_secret.strip()
    path_str = settings.kroniam_client_secret_file.strip()
    if path_str:
        path = Path(path_str)
        try:
            if path.is_file():
                return path.read_text(encoding="utf-8").strip()
        except OSError:
            return ""
    return ""


def _kroniam_base_url(settings: Settings) -> str:
    return (settings.kroniam_internal_url or settings.kroniam_issuer).strip().rstrip("/")


def request_kroniam_service_token(settings: Settings) -> str:
    """Acquires an RFC 8707 client_credentials token scoped to `<KRONIAM_ISSUER>/api/v1/`."""
    base = _kroniam_base_url(settings)
    issuer = settings.kroniam_issuer.strip().rstrip("/")
    client_id = settings.kroniam_client_id.strip()
    client_secret = _read_client_secret(settings)
    if not base or not issuer or not client_id or not client_secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="KronIAM service credentials are not configured.",
        )

    body = urllib.parse.urlencode(
        {
            "grant_type": "client_credentials",
            "client_id": client_id,
            "client_secret": client_secret,
            "resource": f"{issuer}/api/v1/",
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        f"{base}/oauth/token",
        data=body,
        headers={
            "Content-Type": "application/x-www-form-urlencoded",
            "Accept": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=settings.auth_http_timeout_seconds) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
    except (urllib.error.HTTPError, OSError, json.JSONDecodeError):
        logger.warning("Failed to obtain KronIAM client_credentials token for directory API.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="KronIAM directory authentication unavailable.",
        ) from None

    access_token = str(payload.get("access_token") or "").strip()
    if not access_token:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="KronIAM returned an empty service token.",
        )
    return access_token


def fetch_kroniam_organization_members(settings: Settings, external_org_id: str) -> list[dict[str, Any]]:
    """Queries `GET /api/v1/organizations/{org_id}/members/` on KronIAM >= 0.4.0.dev1."""
    base = _kroniam_base_url(settings)
    service_token = request_kroniam_service_token(settings)
    safe_org = urllib.parse.quote(external_org_id.strip(), safe="")
    req = urllib.request.Request(
        f"{base}/api/v1/organizations/{safe_org}/members/",
        headers={
            "Authorization": f"Bearer {service_token}",
            "Accept": "application/json",
        },
        method="GET",
    )
    try:
        with urllib.request.urlopen(req, timeout=settings.auth_http_timeout_seconds) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        if exc.code in (401, 403):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="La aplicación no tiene permiso de directorio sobre esta organización en KronIAM.",
            ) from None
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Directorio de KronIAM no disponible.",
        ) from None
    except (OSError, json.JSONDecodeError):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Directorio de KronIAM no disponible.",
        ) from None

    raw_items = payload.get("results") if isinstance(payload, dict) else payload
    if not isinstance(raw_items, list):
        return []
    members: list[dict[str, Any]] = []
    for item in raw_items:
        if not isinstance(item, dict):
            continue
        members.append(
            {
                "external_sub": str(item.get("id") or item.get("sub") or ""),
                "email": str(item.get("email") or ""),
                "display_name": str(item.get("display_name") or item.get("name") or ""),
                "status": str(item.get("status") or "active").upper(),
                "roles": list(item.get("roles") or []),
            }
        )
    return members


def sync_organization_tenant(
    session: Session,
    principal: PrincipalContext,
    *,
    external_org_id: str,
    name: str,
) -> dict[str, Any]:
    """Idempotently maps a KronIAM Organization UUID to a local `public.tenants` row (KIAM-F4-T02)."""
    if not principal.is_platform_admin and not principal.tenant_admin_ids:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Solo administradores pueden sincronizar organizaciones con espacios.",
        )

    clean_org = external_org_id.strip()
    clean_name = name.strip()
    existing = session.execute(
        text(
            """
            SELECT tenant_id, name, status, external_org_id
            FROM public.tenants
            WHERE external_org_id = :org_id
            """
        ),
        {"org_id": clean_org},
    ).mappings().first()

    if existing is not None:
        if clean_name and existing["name"] != clean_name:
            session.execute(
                text("UPDATE public.tenants SET name = :name, updated_at = NOW() WHERE tenant_id = :tid"),
                {"name": clean_name, "tid": existing["tenant_id"]},
            )
            session.commit()
            return {
                "tenant_id": str(existing["tenant_id"]),
                "name": clean_name,
                "status": str(existing["status"]),
                "external_org_id": clean_org,
                "created": False,
            }
        return {
            "tenant_id": str(existing["tenant_id"]),
            "name": str(existing["name"]),
            "status": str(existing["status"]),
            "external_org_id": clean_org,
            "created": False,
        }

    tenant_id = str(uuid4())
    session.execute(
        text(
            """
            INSERT INTO public.tenants (tenant_id, name, status, created_by_user_id, external_org_id)
            VALUES (:tid, :name, 'ACTIVE', :actor, :org_id)
            """
        ),
        {"tid": tenant_id, "name": clean_name, "actor": principal.principal_id, "org_id": clean_org},
    )
    record_audit_log(
        session,
        action="tenant_org_synced",
        resource_type="tenant",
        resource_id=tenant_id,
        actor_user_id=principal.principal_id,
        tenant_id=tenant_id,
        metadata={"external_org_id": clean_org, "name": clean_name},
    )
    session.commit()
    return {
        "tenant_id": tenant_id,
        "name": clean_name,
        "status": "ACTIVE",
        "external_org_id": clean_org,
        "created": True,
    }
