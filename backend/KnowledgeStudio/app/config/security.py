"""Authenticated caller of Knowledge Studio, always bound to an active tenant."""

from __future__ import annotations

from typing import Any

from fastapi import Depends, HTTPException

from app.config.identity import require_authenticated_user


def require_studio_user(identity: dict[str, Any] = Depends(require_authenticated_user)) -> dict[str, Any]:
    if not identity["active_tenant_id"]:
        raise HTTPException(status_code=403, detail="Se requiere una empresa activa.")
    return {
        "user_id": identity["user_id"],
        "active_tenant_id": identity["active_tenant_id"],
        "is_superuser": identity["is_superuser"],
    }
