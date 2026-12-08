"""Internal service-to-service routes for shared E5 query embeddings (EVO-016)."""

from __future__ import annotations

import hmac
from fastapi import APIRouter, Depends, Header, HTTPException, status
from pydantic import BaseModel, Field

from app.config.settings import Settings, get_settings

router = APIRouter()
DEFAULT_E5_MODEL_NAME = "intfloat/multilingual-e5-small"


class EmbedQueryRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=8192)


class EmbedQueryResponse(BaseModel):
    embedding: list[float]
    dimensions: int
    model: str


def get_internal_embedding_provider():
    from app.infrastructure.ai.embedding_provider_local import LocalEmbeddingProvider

    return LocalEmbeddingProvider()


@router.post("/embed-query", response_model=EmbedQueryResponse)
def embed_query(
    payload: EmbedQueryRequest,
    x_internal_service_token: str | None = Header(default=None, alias="X-Internal-Service-Token"),
    settings: Settings = Depends(get_settings),
    provider=Depends(get_internal_embedding_provider),
) -> EmbedQueryResponse:
    expected = settings.embedding_internal_token.strip()
    if expected:
        provided = (x_internal_service_token or "").strip()
        if not provided or not hmac.compare_digest(provided, expected):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Token de servicio interno inválido o ausente.",
            )
    clean_text = payload.text.strip()
    if not clean_text:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="El texto de consulta no puede estar vacío.",
        )
    vector = provider.embed_query(clean_text)
    return EmbedQueryResponse(embedding=vector, dimensions=len(vector), model=DEFAULT_E5_MODEL_NAME)
