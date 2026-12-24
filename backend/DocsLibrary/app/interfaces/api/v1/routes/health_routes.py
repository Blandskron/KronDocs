
from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.config.database import get_session
from app.infrastructure.database.models import (
    DocumentModel, DocumentAssignmentModel, DocumentEmbeddingModel,
    DocumentVersionModel, TagModel, DocumentTagModel,
    DocumentFolderModel, DocumentFolderItemModel, DocumentFavoriteModel,
)

router = APIRouter()


@router.get("/health")
def health(response: Response) -> dict[str, str]:
    """Report process liveness without contacting dependencies."""
    response.headers["Cache-Control"] = "no-store"
    return {"status": "ok"}


@router.get("/health/db", responses={503: {"description": "Dependencies unavailable"}})
def health_db(response: Response, session: Session = Depends(get_session)) -> dict[str, str]:
    response.headers["Cache-Control"] = "no-store"
    try:
        for model in (DocumentModel, DocumentEmbeddingModel,
                      DocumentFolderModel, DocumentFolderItemModel, DocumentFavoriteModel,
                      DocumentVersionModel, TagModel, DocumentTagModel):
            session.execute(select(model).limit(0))
        session.execute(select(DocumentAssignmentModel.document_id, DocumentAssignmentModel.assigned_to_user_id,
                               DocumentAssignmentModel.assigned_by_user_id, DocumentAssignmentModel.status).limit(0))
        # STRICT calls with NULL can skip execution (and its ACL check), so verify explicitly.
        if not session.scalar(text("SELECT has_function_privilege(current_user, 'public.library_lock_document_reference(text)', 'EXECUTE')")):
            raise ValueError("Reference lock permission required.")
        session.execute(text("SELECT public.library_lock_document_reference(NULL::text)"))
    except (ValueError, SQLAlchemyError) as exc:
        raise HTTPException(status_code=503, detail="Document library dependencies are unavailable.",
                            headers={"Cache-Control": "no-store"}) from exc
    return {"status": "ok"}
