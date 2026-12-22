"""Tests for EVO-016: optional reranker, multi-turn query rewrite, and shared E5 client."""

from __future__ import annotations

from app.domain.chat import ChatMessage, MessageRole
from app.domain.embeddings import SearchResult
from app.infrastructure.ai.optional_reranker import (
    OptionalCrossEncoderReranker,
    SharedEmbeddingHttpClient,
    rewrite_multiturn_query,
)


def test_reranker_is_noop_when_disabled_and_promotes_exact_match_when_enabled() -> None:
    c1 = SearchResult("d1", "c1", 0, "Texto generico sin terminos clave", 0.82, "a.pdf")
    c2 = SearchResult("d2", "c2", 0, "El plazo maximo de garantia legal es de 45 dias", 0.78, "b.pdf")

    disabled = OptionalCrossEncoderReranker(enabled=False)
    assert [c.chunk_id for c in disabled.rerank("plazo garantia legal", [c1, c2])] == ["c1", "c2"]

    enabled = OptionalCrossEncoderReranker(enabled=True)
    reranked = enabled.rerank("plazo garantia legal", [c1, c2])
    assert reranked[0].chunk_id == "c2"
    assert "reranker_score" in reranked[0].metadata


def test_rewrite_multiturn_query_expands_short_followup() -> None:
    history = [ChatMessage(role=MessageRole.USER, content="Que dice el contrato de arriendo sobre renovacion?")]
    expanded = rewrite_multiturn_query("Y el plazo?", history)
    assert "contrato de arriendo" in expanded

    long_q = "Cual es la penalizacion exacta por incumplimiento de SLA en el anexo tecnico vigente?"
    assert rewrite_multiturn_query(long_q, history) == long_q


def test_shared_embedding_http_client_parses_vector() -> None:
    client = SharedEmbeddingHttpClient(
        "http://rag-document-embedding-service:8000",
        transport=lambda _url, _payload, _t: {"embedding": [0.1, 0.2, 0.3] * 128},
    )
    assert client.embed_query("consulta") == [0.1, 0.2, 0.3] * 128
    assert client.embed_text("consulta") == [0.1, 0.2, 0.3] * 128


def test_reranker_uses_onnx_scorer_when_provided() -> None:
    c1 = SearchResult("d1", "c1", 0, "contenido a", 0.90, "a.pdf")
    c2 = SearchResult("d2", "c2", 0, "contenido b relevante", 0.50, "b.pdf")
    reranker = OptionalCrossEncoderReranker(
        enabled=True,
        onnx_scorer=lambda _q, text: 0.99 if "relevante" in text else 0.10,
    )
    assert reranker.backend_mode == "onnx"
    ranked = reranker.rerank("buscar relevante", [c1, c2])
    assert ranked[0].chunk_id == "c2"
    assert ranked[0].metadata["reranker_mode"] == "onnx"


def test_ask_document_chat_wires_optional_rewrite_and_reranker_disabled_by_default() -> None:
    from app.application.chat.use_cases.ask_document_chat import AskDocumentChat

    seen_queries: list[str] = []
    seen_llm_questions: list[str] = []

    class FakeSearch:
        def execute(self, question: str, document_ids=None):
            seen_queries.append(question)
            return [
                SearchResult("d1", "c1", 0, "Texto generico sin terminos clave", 0.85, "a.pdf"),
                SearchResult("d2", "c2", 0, "El contrato de arriendo establece plazo de 30 dias", 0.72, "b.pdf"),
            ]

        def get_document_context(self, document_ids, limit_per_document=16):
            return []

    class FakeLLM:
        def answer_with_context(self, question, results, history=None, mode="qa"):
            seen_llm_questions.append(question)
            return f"Top={results[0].chunk_id}"

    class FakeHistory:
        def get_user_history(self, session_id, limit=6):
            return [ChatMessage(role=MessageRole.USER, content="Que dice el contrato de arriendo?")]

        def save_turn(self, session_id, question, answer, sources):
            pass

    # Disabled by default: no rewrite, no reranking
    use_case_default = AskDocumentChat(
        search_similar_chunks=FakeSearch(),
        llm_provider=FakeLLM(),
        chat_history_repository=FakeHistory(),
        reranker=OptionalCrossEncoderReranker(enabled=False),
        query_rewrite_enabled=False,
    )
    ans_default = use_case_default.execute("Y el plazo?", session_id="s1")
    assert seen_queries[-1] == "Y el plazo?"
    assert ans_default.answer == "Top=c1"

    # Enabled: query rewritten for retrieval, original question kept for LLM, c2 promoted by reranker
    use_case_enabled = AskDocumentChat(
        search_similar_chunks=FakeSearch(),
        llm_provider=FakeLLM(),
        chat_history_repository=FakeHistory(),
        reranker=OptionalCrossEncoderReranker(enabled=True),
        query_rewrite_enabled=True,
    )
    ans_enabled = use_case_enabled.execute("Y el plazo?", session_id="s1")
    assert "contrato de arriendo" in seen_queries[-1]
    assert seen_llm_questions[-1] == "Y el plazo?"
    assert ans_enabled.answer == "Top=c2"
    assert ans_enabled.sources[0].chunk_id == "c2"
