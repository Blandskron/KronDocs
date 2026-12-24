import logging
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.config.database import get_session
from app.infrastructure.database.models import DocumentAssignmentModel, DocumentModel, TransferEventModel

router = APIRouter()
logger = logging.getLogger("app.health")


class HealthResponse(BaseModel):
    status: Literal["ok"]


@router.get("/health", response_model=HealthResponse)
def health() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/health/db", response_model=HealthResponse, responses={
    503: {"description": "Schema, permissions or database unavailable."},
})
def health_db(session: Session = Depends(get_session)) -> dict[str, str]:
    try:
        # Check every mapped column, including an empty table, without reading history.
        session.execute(select(TransferEventModel).limit(0))
        session.execute(select(DocumentModel).limit(0))
        session.execute(select(DocumentAssignmentModel).limit(0))
        if not session.scalar(text("SELECT has_function_privilege(current_user, 'public.transfer_lock_document_reference(text)', 'EXECUTE')")):
            raise ValueError("Reference lock permission required.")
        # Non-null probe executes the STRICT helper and checks its owner's table ACL too.
        session.execute(text("SELECT public.transfer_lock_document_reference(''::text)"))
    except (ValueError, SQLAlchemyError) as exc:
        # La respuesta pública es genérica; el operador ve qué dependencia falló, sin rutas ni SQL.
        logger.warning("Readiness failed: %s sqlstate=%s", type(exc).__name__,
                       getattr(getattr(exc, "orig", None), "sqlstate", None))
        raise HTTPException(status_code=503, detail="Document transfer dependencies are unavailable.") from exc
    return {"status": "ok"}
