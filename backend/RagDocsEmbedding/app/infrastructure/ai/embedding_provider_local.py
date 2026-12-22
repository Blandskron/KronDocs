from functools import lru_cache
from os import environ
from threading import Lock

from sentence_transformers import SentenceTransformer

from app.shared.constants import DEFAULT_E5_MODEL_DIR
from app.shared.errors import ExternalServiceError

MODEL_NAME = "intfloat/multilingual-e5-small"


_model_lock = Lock()


@lru_cache(maxsize=1)
def _load_model_once() -> SentenceTransformer:
    return SentenceTransformer(
        environ.get("E5_MODEL_DIR", DEFAULT_E5_MODEL_DIR),
        device="cpu",
        local_files_only=True,
        model_kwargs={"use_safetensors": True},
    )


def _load_model() -> SentenceTransformer:
    # lru_cache alone lets the warm-up thread and a first request load the weights twice.
    with _model_lock:
        return _load_model_once()


def warm_up() -> None:
    """Load the weights and run one passage so the first upload does not pay the cold start."""
    _load_model().encode(["passage: warm-up"], normalize_embeddings=True)


class LocalEmbeddingProvider:
    def embed_text(self, text: str) -> list[float]:
        return self.embed_batch([text])[0]

    def embed_query(self, text: str) -> list[float]:
        clean = (text or "").strip()
        if not clean:
            raise ValueError("Query text must not be empty.")
        try:
            vectors = _load_model().encode(
                [f"query: {clean}"],
                normalize_embeddings=True,
            )
            return vectors.tolist()[0]
        except (OSError, RuntimeError, ValueError) as exc:
            raise ExternalServiceError("No se pudo generar el embedding de consulta local.") from exc

    def embed_batch(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        try:
            vectors = _load_model().encode(
                [f"passage: {text}" for text in texts],
                normalize_embeddings=True,
            )
            return vectors.tolist()
        except (OSError, RuntimeError, ValueError) as exc:
            raise ExternalServiceError("No se pudieron generar los embeddings locales.") from exc
