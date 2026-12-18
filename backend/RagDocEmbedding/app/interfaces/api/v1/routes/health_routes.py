import logging
import shutil
from os import environ
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.config.database import get_session
from app.infrastructure.database.models import DocumentEmbeddingModel, DocumentModel
from app.shared.constants import DEFAULT_E5_MODEL_DIR, REQUIRED_E5_MODEL_FILES

router = APIRouter()
logger = logging.getLogger("app.health")


class HealthResponse(BaseModel):
    status: Literal["ok"]


@router.get("/health", response_model=HealthResponse)
def health() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/health/db", response_model=HealthResponse, responses={
    503: {"description": "Database, schema or table privileges unavailable."},
})
def health_db(session: Session = Depends(get_session)) -> dict[str, str]:
    try:
        # Every documents column the service reads, without reading any row. Chunk content is
        # write-only for this role, so the index is checked through its privileges instead.
        session.execute(select(DocumentModel).limit(0))
        session.execute(select(DocumentEmbeddingModel.chunk_id).limit(0))
        if not session.scalar(text(
            "SELECT has_any_column_privilege(current_user, 'public.documents', 'INSERT')"
            " AND has_any_column_privilege(current_user, 'public.documents', 'UPDATE')"
            " AND has_any_column_privilege(current_user, 'public.document_embeddings', 'INSERT')"
            " AND has_table_privilege(current_user, 'public.document_embeddings', 'DELETE')"
        )):
            raise PermissionError("Indexing privileges missing.")
    except (SQLAlchemyError, PermissionError) as exc:
        logger.warning("Readiness failed: %s sqlstate=%s", type(exc).__name__,
                       getattr(getattr(exc, "orig", None), "sqlstate", None))
        raise HTTPException(status_code=503, detail="Document database is unavailable.") from exc
    return {"status": "ok"}


@router.get("/health/ai", response_model=HealthResponse, responses={
    503: {"description": "Local E5 model files or Tesseract OCR missing."},
})
def health_ai() -> dict[str, str]:
    # Checks the artifacts without loading ~500 MB of weights into memory.
    model_dir = Path(environ.get("E5_MODEL_DIR", DEFAULT_E5_MODEL_DIR))
    missing = [name for name in REQUIRED_E5_MODEL_FILES if not (model_dir / name).is_file()]
    if shutil.which("tesseract") is None:
        missing.append("tesseract")
    if missing:
        logger.warning("AI readiness failed: missing %s", ", ".join(missing))
        raise HTTPException(status_code=503, detail="Local embedding model or OCR is unavailable.")
    return {"status": "ok"}
