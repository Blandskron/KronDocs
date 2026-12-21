import logging
from pathlib import Path
from typing import Literal

from cryptography.exceptions import UnsupportedAlgorithm
from cryptography.hazmat.primitives.asymmetric.rsa import RSAPublicKey
from cryptography.hazmat.primitives.serialization import load_pem_public_key
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.config.database import get_session
from app.config.settings import Settings, get_settings

router = APIRouter()
logger = logging.getLogger("app.health")

REQUIRED_TABLES = (
    "tenants",
    "tenant_areas",
    "tenant_memberships",
    "tenant_groups",
    "tenant_group_permissions",
    "tenant_user_groups",
    "tenant_integrations",
    "workspace_principals",
    "audit_logs",
)


class HealthResponse(BaseModel):
    status: Literal["ok"]


@router.get("/health", response_model=HealthResponse)
def health() -> dict[str, str]:
    return {"status": "ok"}


@router.get(
    "/health/db",
    response_model=HealthResponse,
    responses={
        503: {"description": "Auth public key, schema, permissions or database unavailable."},
    },
)
def health_db(
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
) -> dict[str, str]:
    try:
        if settings.auth_provider == "legacy":
            key = load_pem_public_key(Path(settings.auth_jwt_public_key_path).read_bytes())
            if not isinstance(key, RSAPublicKey):
                raise ValueError("RSA public key required.")
        for table in REQUIRED_TABLES:
            session.execute(text(f"SELECT 1 FROM public.{table} LIMIT 0"))
    except (OSError, ValueError, UnsupportedAlgorithm, SQLAlchemyError) as exc:
        logger.warning(
            "Readiness failed: %s sqlstate=%s",
            type(exc).__name__,
            getattr(getattr(exc, "orig", None), "sqlstate", None),
        )
        raise HTTPException(
            status_code=503,
            detail="Workspace control dependencies are unavailable.",
        ) from exc
    return {"status": "ok"}
