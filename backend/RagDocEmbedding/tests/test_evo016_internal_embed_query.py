"""Tests for EVO-016 internal shared E5 query embedding endpoint."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.config.settings import Settings, get_settings
from app.interfaces.api.v1.routes.internal_routes import get_internal_embedding_provider, router


class _FakeProvider:
    def __init__(self) -> None:
        self.calls: list[str] = []

    def embed_query(self, text: str) -> list[float]:
        self.calls.append(text)
        return [0.25] * 384


TOKEN = "synthetic-internal-token"
HEADERS = {"X-Internal-Service-Token": TOKEN}


def _build_client(*, token: str = TOKEN) -> tuple[TestClient, _FakeProvider]:
    app = FastAPI()
    app.include_router(router, prefix="/api/v1/internal")
    fake = _FakeProvider()
    app.dependency_overrides[get_internal_embedding_provider] = lambda: fake
    app.dependency_overrides[get_settings] = lambda: Settings(
        database_url="postgresql://user:pass@127.0.0.1:5432/test",
        embedding_internal_token=token,
    )
    return TestClient(app), fake


def test_internal_embed_query_returns_384_vector() -> None:
    client, fake = _build_client()
    resp = client.post("/api/v1/internal/embed-query", json={"text": "clausula de garantia"}, headers=HEADERS)
    assert resp.status_code == 200
    body = resp.json()
    assert body["dimensions"] == 384
    assert len(body["embedding"]) == 384
    assert fake.calls == ["clausula de garantia"]


def test_internal_embed_query_enforces_token_when_configured() -> None:
    client, _ = _build_client(token="internal-secret-test")
    denied = client.post("/api/v1/internal/embed-query", json={"text": "consulta"})
    assert denied.status_code == 403

    allowed = client.post(
        "/api/v1/internal/embed-query",
        json={"text": "consulta"},
        headers={"X-Internal-Service-Token": "internal-secret-test"},
    )
    assert allowed.status_code == 200
    assert allowed.json()["dimensions"] == 384


def test_internal_embed_query_rejects_blank_text() -> None:
    client, _ = _build_client()
    resp = client.post("/api/v1/internal/embed-query", json={"text": "   "}, headers=HEADERS)
    assert resp.status_code == 422


def test_internal_embed_query_is_disabled_without_configured_token() -> None:
    client, fake = _build_client(token="  ")
    for headers in ({}, {"X-Internal-Service-Token": ""}, {"X-Internal-Service-Token": "cualquiera"}):
        resp = client.post("/api/v1/internal/embed-query", json={"text": "consulta"}, headers=headers)
        assert resp.status_code == 404
    assert fake.calls == []


def test_internal_embed_query_rejects_wrong_or_non_ascii_token() -> None:
    client, fake = _build_client()
    for value in (b"synthetic-internal-tokem", "token-ñ".encode()):
        resp = client.post(
            "/api/v1/internal/embed-query", json={"text": "consulta"},
            headers={"X-Internal-Service-Token": value},
        )
        assert resp.status_code == 403
    assert fake.calls == []
