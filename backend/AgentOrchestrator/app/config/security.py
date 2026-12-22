"""JWT RS256 authentication for AgentOrchestrator (AG-004)."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.config.identity_verifier import (
    IdentityServiceUnavailableError,
    IdentityUnauthorizedError,
    get_default_identity_verifier,
)
from app.config.kroniam_verifier import is_kroniam_provider, verify_kroniam_bearer

_bearer = HTTPBearer(auto_error=False)


def require_agent_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
) -> dict[str, Any]:
    if credentials is None or credentials.scheme.lower() != "bearer" or not credentials.credentials.strip():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Autenticación requerida para AgentOrchestrator.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if is_kroniam_provider():
        claims = verify_kroniam_bearer(credentials.credentials)
        return {
            "user_id": str(claims["user_id"]),
            "active_tenant_id": str(claims.get("active_tenant_id") or "default"),
            "is_superuser": bool(claims.get("is_superuser")),
            "raw_token": credentials.credentials,
        }
    key_path = Path(os.environ.get("AUTH_JWT_PUBLIC_KEY_PATH", "/app/auth_keys/public.pem"))
    if not key_path.is_file():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Clave pública de verificación JWT no disponible.",
        )
    algorithm = os.environ.get("AUTH_JWT_ALGORITHM", "RS256")
    if algorithm != "RS256":
        raise HTTPException(503, "Algoritmo JWT no admitido.")
    try:
        payload = jwt.decode(
            credentials.credentials,
            key_path.read_text(encoding="utf-8"),
            algorithms=[algorithm],
            options={"require": ["exp", "user_id"]},
        )
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token de sesión inválido o expirado.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from None
    if payload.get("token_type") != "access":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Se requiere un token de acceso.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    tenant = payload.get("active_tenant_id", payload.get("tenant_id"))
    for value in (payload["user_id"], tenant):
        if isinstance(value, bool) or not isinstance(value, (str, int)) or not str(value).strip():
            raise HTTPException(403, "Identidad o empresa activa incompleta.")
    identity = {
        "user_id": str(payload["user_id"]),
        "active_tenant_id": str(tenant),
        "is_superuser": payload.get("is_superuser") is True or payload.get("is_superadmin") is True,
        "raw_token": credentials.credentials,
    }
    auth_identity_url = os.environ.get("AUTH_IDENTITY_URL", "").strip()
    if auth_identity_url:
        try:
            live = get_default_identity_verifier().verify(
                raw_token=credentials.credentials,
                auth_identity_url=auth_identity_url,
            )
            if any(live.get(key) != identity[key] for key in ("user_id", "active_tenant_id")):
                raise HTTPException(403, "La sesión ya no corresponde a la empresa activa.")
            identity["is_superuser"] = bool(live.get("is_superuser", identity["is_superuser"]))
        except IdentityUnauthorizedError as exc:
            raise HTTPException(status_code=exc.status_code, detail=str(exc)) from None
        except IdentityServiceUnavailableError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=str(exc),
            ) from None
    return identity

