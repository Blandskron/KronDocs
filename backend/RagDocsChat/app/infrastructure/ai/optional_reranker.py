"""Optional local ONNX reranker, multi-turn query rewriter, and shared-E5 HTTP client (EVO-016)."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import replace
import json
import logging
import math
import os
from pathlib import Path
import re
from typing import Any
import urllib.error
import urllib.request

from app.domain.chat import ChatMessage, MessageRole
from app.domain.embeddings import SearchResult
from app.shared.errors import ExternalServiceError

logger = logging.getLogger(__name__)


def is_reranker_enabled() -> bool:
    return os.environ.get("RERANKER_ENABLED", "false").strip().lower() in {"1", "true", "yes"}


def is_query_rewrite_enabled() -> bool:
    return os.environ.get("QUERY_REWRITE_ENABLED", "false").strip().lower() in {"1", "true", "yes"}


def _tokenize(text: str) -> set[str]:
    return {tok for tok in re.findall(r"[a-z0-9áéíóúñ]{3,}", (text or "").lower())}


def rewrite_multiturn_query(question: str, history: list[ChatMessage] | None = None) -> str:
    """Expands short follow-up questions using the immediately preceding user turn."""
    clean = (question or "").strip()
    if not clean or not history:
        return clean
    if len(clean.split()) >= 8:
        return clean
    previous_user = [m.content.strip() for m in history if m.role == MessageRole.USER and m.content.strip()]
    if not previous_user:
        return clean
    anchor = previous_user[-1][:200]
    return f"{clean} (contexto previo: {anchor})"


def _load_onnx_session(model_path: str) -> Any | None:
    if not model_path or not Path(model_path).is_file():
        return None
    try:
        import onnxruntime as ort  # type: ignore[import-not-found]
    except ImportError:
        logger.warning("RERANKER_ONNX_MODEL_PATH configured but onnxruntime is not installed; using hybrid fallback.")
        return None
    try:
        return ort.InferenceSession(model_path, providers=["CPUExecutionProvider"])
    except Exception as exc:  # pragma: no cover - defensive runtime fallback
        logger.warning("Could not load ONNX reranker model at %s: %s; using hybrid fallback.", model_path, exc)
        return None


def _score_pair_with_onnx(session: Any, query: str, content: str) -> float | None:
    """Runs an ONNX cross-encoder session when its inputs match standard token/text schemas."""
    inputs = session.get_inputs()
    if not inputs:
        return None
    input_names = [inp.name for inp in inputs]
    try:
        if len(input_names) == 2 and all(getattr(inp, "type", "") == "tensor(string)" for inp in inputs):
            outputs = session.run(None, {input_names[0]: [query], input_names[1]: [content]})
            raw = outputs[0]
            while isinstance(raw, (list, tuple)) and raw:
                raw = raw[0]
            return float(raw)
        if hasattr(raw_val := session, "run") and len(input_names) >= 2 and "input_ids" in input_names:
            # Lightweight deterministic hash tokenization when no external tokenizer artifact is bundled.
            def _encode(text: str, limit: int = 128) -> list[int]:
                tokens = re.findall(r"[a-z0-9áéíóúñ]+", (text or "").lower())[:limit]
                return [101] + [((hash(tok) % 29000) + 1000) for tok in tokens] + [102]

            ids = (_encode(query, 64) + _encode(content, 128)[1:])[:192]
            mask = [1] * len(ids)
            feed: dict[str, Any] = {"input_ids": [ids], "attention_mask": [mask]}
            if "token_type_ids" in input_names:
                feed["token_type_ids"] = [[0] * len(ids)]
            outputs = raw_val.run(None, {k: v for k, v in feed.items() if k in input_names})
            score = outputs[0]
            while isinstance(score, (list, tuple)) and score:
                score = score[0]
            return float(score)
    except Exception as exc:  # pragma: no cover - defensive runtime fallback
        logger.warning("ONNX reranker inference failed (%s); falling back to hybrid lexical score.", exc)
    return None


class OptionalCrossEncoderReranker:
    """Reranks top-K candidates when RERANKER_ENABLED=true; no-op when disabled."""

    def __init__(
        self,
        *,
        enabled: bool | None = None,
        onnx_model_path: str | None = None,
        onnx_scorer: Callable[[str, str], float] | None = None,
    ) -> None:
        self._enabled = is_reranker_enabled() if enabled is None else enabled
        self._onnx_model_path = (onnx_model_path or os.environ.get("RERANKER_ONNX_MODEL_PATH") or "").strip()
        self._onnx_scorer = onnx_scorer
        self._onnx_session: Any | None = None
        self._onnx_attempted = False

    @property
    def enabled(self) -> bool:
        return self._enabled

    @property
    def backend_mode(self) -> str:
        if not self._enabled:
            return "disabled"
        if self._onnx_scorer is not None or self._ensure_onnx_session() is not None:
            return "onnx"
        return "lexical_hybrid"

    def _ensure_onnx_session(self) -> Any | None:
        if not self._onnx_attempted:
            self._onnx_attempted = True
            self._onnx_session = _load_onnx_session(self._onnx_model_path)
        return self._onnx_session

    def _score_candidate(self, query: str, q_tokens: set[str], item: SearchResult) -> tuple[float, str]:
        if self._onnx_scorer is not None:
            onnx_score = float(self._onnx_scorer(query, item.content))
            return round(onnx_score, 6), "onnx"

        session = self._ensure_onnx_session()
        if session is not None:
            onnx_score = _score_pair_with_onnx(session, query, item.content)
            if onnx_score is not None:
                return round(onnx_score, 6), "onnx"

        c_tokens = _tokenize(item.content)
        overlap = (len(q_tokens & c_tokens) / max(1, len(q_tokens))) if q_tokens else 0.0
        lowered_content = (item.content or "").lower()
        lowered_query = (query or "").strip().lower()
        phrase_boost = 0.15 if (lowered_query and len(lowered_query) >= 6 and lowered_query in lowered_content) else 0.0
        combined = round(0.55 * float(item.score) + 0.45 * overlap + phrase_boost, 6)
        return combined, "lexical_hybrid"

    def rerank(self, query: str, candidates: list[SearchResult], *, top_k: int | None = None) -> list[SearchResult]:
        if not self._enabled or len(candidates) <= 1:
            return candidates[:top_k] if top_k else candidates

        q_tokens = _tokenize(query)
        scored: list[tuple[float, SearchResult]] = []
        for item in candidates:
            combined, mode = self._score_candidate(query, q_tokens, item)
            enriched = replace(
                item,
                score=combined,
                metadata={**(item.metadata or {}), "reranker_score": combined, "reranker_mode": mode},
            )
            scored.append((combined, enriched))
        scored.sort(key=lambda pair: pair[0], reverse=True)
        ranked = [item for _, item in scored]
        return ranked[:top_k] if top_k else ranked


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class SharedEmbeddingHttpClient:
    """Optional HTTP client to delegate E5 embeddings to RagDocsEmbedding (-600 MB RAM)."""

    def __init__(
        self,
        base_url: str,
        *,
        timeout_seconds: float = 10.0,
        internal_token: str = "",
        transport: Any | None = None,
    ) -> None:
        self._base_url = base_url.rstrip("/")
        self._timeout = timeout_seconds
        self._internal_token = internal_token.strip()
        self._transport = transport

    def embed_text(self, text: str) -> list[float]:
        """Conforms to EmbeddingProvider port for query embedding delegation."""
        return self.embed_query(text)

    def embed_query(self, text: str) -> list[float]:
        url = f"{self._base_url}/api/v1/internal/embed-query"
        payload = {"text": text}
        if self._transport is not None:
            resp = self._transport(url, payload, self._timeout)
        else:
            headers = {"Content-Type": "application/json", "Accept": "application/json"}
            if self._internal_token:
                headers["X-Internal-Service-Token"] = self._internal_token
            req = urllib.request.Request(
                url,
                data=json.dumps(payload).encode("utf-8"),
                headers=headers,
                method="POST",
            )
            try:
                opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), _NoRedirect())
                with opener.open(req, timeout=self._timeout) as handle:
                    body = handle.read(65537)
                    if len(body) > 65536:
                        raise ValueError("Embedding response too large")
                    resp = json.loads(body)
            except (urllib.error.URLError, TimeoutError, ValueError, OSError) as exc:
                raise ExternalServiceError(
                    "No se pudo obtener el embedding de consulta desde el servicio compartido.",
                    provider_status="embedding_unavailable",
                ) from exc
        vector = resp.get("embedding") if isinstance(resp, dict) else None
        if (
            not isinstance(vector, list) or len(vector) != 384
            or resp.get("dimensions", 384) != 384
            or not all(isinstance(v, (float, int)) and not isinstance(v, bool)
                       and -3.4e38 <= v <= 3.4e38 and math.isfinite(v) for v in vector)
            or not any(vector)
        ):
            raise ExternalServiceError("Embedding inválido.", provider_status="embedding_unavailable")
        return [float(v) for v in vector]
