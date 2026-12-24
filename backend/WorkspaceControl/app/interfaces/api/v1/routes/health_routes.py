import logging
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.config.database import get_session
from app.config.kroniam import client_credentials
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
        503: {"description": "KronIAM client, schema, permissions or database unavailable."},
    },
)
def health_db(
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
) -> dict[str, str]:
    try:
        client_credentials(settings)
        for table in REQUIRED_TABLES:
            session.execute(text(f"SELECT 1 FROM public.{table} LIMIT 0"))
    except (HTTPException, SQLAlchemyError) as exc:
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
