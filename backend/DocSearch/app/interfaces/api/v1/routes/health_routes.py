from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config.database import get_session
from app.infrastructure.database.models import DocumentModel

router = APIRouter()


@router.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/health/db", responses={503: {"description": "Database unavailable"}})
def health_db(session: Session = Depends(get_session)) -> dict[str, str]:
    session.scalar(select(DocumentModel.document_id).limit(1))
    return {"status": "ok"}
