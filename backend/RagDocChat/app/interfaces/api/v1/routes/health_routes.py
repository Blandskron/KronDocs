from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config.database import get_session
from app.config.settings import Settings, get_settings
from app.infrastructure.database.models import ChatMessageModel, ConversationMessageModel, DocumentEmbeddingModel

router = APIRouter()


@router.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/health/db", responses={503: {"description": "Database unavailable"}})
def health_db(session: Session = Depends(get_session)) -> dict[str, str]:
    session.execute(select(
        select(ChatMessageModel.message_id).limit(1).scalar_subquery(),
        select(ConversationMessageModel.message_id).limit(1).scalar_subquery(),
        select(DocumentEmbeddingModel.chunk_id).limit(1).scalar_subquery(),
    ))
    return {"status": "ok"}


@router.get("/health/ai", responses={503: {"description": "Default Groq key or model not configured."}})
def health_ai(settings: Settings = Depends(get_settings)) -> dict[str, str]:
    if not settings.groq_api_key.strip() or not settings.groq_chat_model.strip():
        raise HTTPException(status_code=503, detail="Default Groq key or model not configured.")
    return {"status": "configured"}
