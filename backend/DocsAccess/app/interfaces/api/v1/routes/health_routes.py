from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.config.database import get_session
from app.infrastructure.database.models import DocumentDeletionModel, DocumentModel

router = APIRouter()


@router.get("/health")
def health(response: Response) -> dict[str, str]:
    """Process liveness, independent of identity, storage and PostgreSQL."""
    response.headers["Cache-Control"] = "no-store"
    return {"status": "ok"}


@router.get("/health/db", responses={503: {"description": "Database unavailable"}})
def health_db(response: Response, session: Session = Depends(get_session)) -> dict[str, str]:
    response.headers["Cache-Control"] = "no-store"
    try:
        session.scalar(select(DocumentModel.document_id).limit(1))
        session.scalar(select(DocumentDeletionModel.document_id).limit(1))
        session.execute(text("SELECT * FROM public.access_active_principal(NULL::text)"))
        session.execute(text("SELECT * FROM public.access_active_tenant(NULL::text)"))
        session.execute(text("SELECT * FROM public.access_active_membership(NULL::text, NULL::text)"))
    except SQLAlchemyError as exc:
        raise HTTPException(status_code=503, detail="Document access database is unavailable.",
                            headers={"Cache-Control": "no-store"}) from exc
    return {"status": "ok"}
