from fastapi import Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.application.chat.use_cases.ask_document_chat import AskDocumentChat
from app.application.embeddings.use_cases.search_similar_chunks import SearchSimilarChunks
from app.config.database import get_session
from app.config.security import is_superadmin_user, require_authenticated_user
from app.config.settings import Settings, get_settings
from app.application.embeddings.ports.embedding_provider import EmbeddingProvider
from app.infrastructure.ai.embedding_provider_local import LocalEmbeddingProvider
from app.infrastructure.ai.groq_config_resolver import EffectiveGroqConfig, get_groq_config_resolver
from app.infrastructure.ai.llm_provider_factory import LLMProviderConfig, build_llm_provider as build_provider_from_config
from app.infrastructure.ai.llm_provider_groq import GroqLLMProvider
from app.infrastructure.ai.optional_reranker import OptionalCrossEncoderReranker, SharedEmbeddingHttpClient
from app.infrastructure.database.repositories.chat_history_repository_pg import ChatHistoryRepositoryPg
from app.infrastructure.database.repositories.vector_repository_pgvector import VectorRepositoryPgVector


def build_embedding_provider(settings: Settings | None = None) -> EmbeddingProvider:
    if settings is not None and settings.shared_embedding_service_url.strip():
        return SharedEmbeddingHttpClient(
            base_url=settings.shared_embedding_service_url.strip(),
            timeout_seconds=settings.shared_embedding_timeout_seconds,
            internal_token=settings.shared_embedding_internal_token,
        )
    return LocalEmbeddingProvider()


def build_llm_provider(
    settings: Settings,
    effective: EffectiveGroqConfig | LLMProviderConfig | None = None,
) -> GroqLLMProvider:
    if isinstance(effective, LLMProviderConfig):
        return build_provider_from_config(effective)
    if effective is not None:
        return GroqLLMProvider(
            api_key=effective.api_key,
            model=effective.model,
            max_tokens=effective.max_tokens,
            temperature=effective.temperature,
            timeout_seconds=effective.timeout_seconds,
        )
    return GroqLLMProvider(
        api_key=settings.groq_api_key,
        model=settings.groq_chat_model,
        max_tokens=settings.chat_completion_max_tokens,
        temperature=settings.chat_completion_temperature,
        timeout_seconds=settings.chat_completion_timeout_seconds,
    )


def get_ask_document_chat(
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
    current_user: dict = Depends(require_authenticated_user),
) -> AskDocumentChat:
    active_perms = current_user.get("active_permissions") or []
    if not (is_superadmin_user(current_user) or "*" in active_perms or "use_chat" in active_perms):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No tienes permisos para usar el chat conversacional.",
        )

    embedding_provider = build_embedding_provider(settings)
    vector_repository = VectorRepositoryPgVector(session, current_user=current_user)
    search_similar_chunks = SearchSimilarChunks(
        embedding_provider=embedding_provider,
        vector_repository=vector_repository,
        limit=settings.vector_search_limit,
        min_score=settings.min_similarity_score,
    )
    tenant_id = current_user.get("active_tenant_id")
    try:
        resolver = get_groq_config_resolver(settings.provider_config_cache_ttl_seconds)
        config = resolver.resolve_active_provider(session, settings, tenant_id)
        provider = build_llm_provider(settings, effective=config)
    except (ValueError, TypeError, OverflowError) as exc:
        raise HTTPException(status_code=503, detail="Configuración de IA no disponible.") from exc
    reranker = OptionalCrossEncoderReranker(
        enabled=settings.reranker_enabled,
        onnx_model_path=settings.reranker_onnx_model_path,
    )
    return AskDocumentChat(
        search_similar_chunks=search_similar_chunks,
        llm_provider=provider,
        # Retrieval returns detached values. Release the connection before waiting for the LLM.
        release_reads=session.rollback,
        chat_history_repository=ChatHistoryRepositoryPg(session, current_user=current_user),
        reranker=reranker,
        query_rewrite_enabled=settings.query_rewrite_enabled,
    )
