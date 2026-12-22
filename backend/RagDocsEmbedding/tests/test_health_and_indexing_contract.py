"""Readiness probes and the OpenAPI contract of process, reindex and status."""

import logging
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.config.database import get_session
from app.config.settings import get_settings
from app.main import app
from app.shared.constants import REQUIRED_E5_MODEL_FILES


@pytest.fixture
def client():
    yield TestClient(app, raise_server_exceptions=False)
    app.dependency_overrides.clear()


def test_ai_readiness_checks_model_files_and_ocr(client, tmp_path, monkeypatch, caplog):
    monkeypatch.setenv("E5_MODEL_DIR", str(tmp_path))
    with caplog.at_level(logging.WARNING, logger="app.health"):
        missing = client.get("/api/v1/health/ai")
    assert missing.status_code == 503
    assert "model.safetensors" in caplog.text and str(tmp_path) not in caplog.text
    for name in REQUIRED_E5_MODEL_FILES:
        (tmp_path / name).write_bytes(b"synthetic")
    assert client.get("/api/v1/health/ai").json() == {"status": "ok"}
    monkeypatch.setattr("app.interfaces.api.v1.routes.health_routes.shutil.which", lambda _name: None)
    assert client.get("/api/v1/health/ai").status_code == 503


def test_db_readiness_uses_runtime_role(client):
    engine = create_engine(get_settings().database_url)
    try:
        def session():
            with Session(engine) as value:
                yield value
        app.dependency_overrides[get_session] = session
        assert client.get("/api/v1/health/db").json() == {"status": "ok"}
    finally:
        engine.dispose()


def test_db_readiness_fails_without_indexing_privileges(client):
    class ReadOnly:
        def execute(self, *_args):
            return None

        def scalar(self, *_args):
            return False

    app.dependency_overrides[get_session] = lambda: ReadOnly()
    assert client.get("/api/v1/health/db").status_code == 503


def test_db_readiness_outage_is_503_and_private(client, caplog):
    class Broken:
        def execute(self, *_args):
            raise OperationalError("SELECT secret_column", {"p": "persona@example.test"}, SimpleNamespace(sqlstate="57P01"))

    app.dependency_overrides[get_session] = lambda: Broken()
    with caplog.at_level(logging.WARNING, logger="app.health"):
        response = client.get("/api/v1/health/db")
    assert response.status_code == 503
    assert response.json() == {"detail": "Document database is unavailable."}
    assert "sqlstate=57P01" in caplog.text and "persona@example.test" not in caplog.text


def test_indexing_and_status_contract_is_documented():
    paths = app.openapi()["paths"]
    for alias in ("process", "reindex"):
        operation = paths[f"/api/v1/documents/{{document_id}}/{alias}"]["post"]
        assert {"200", "404", "409", "422", "503"} <= set(operation["responses"])
    status = paths["/api/v1/documents/{document_id}/status"]["get"]
    assert "404" in status["responses"]
    schemas = app.openapi()["components"]["schemas"]
    assert set(schemas["DocumentStatus"]["enum"]) == {"PENDING", "REINDEX_REQUIRED", "PROCESSING", "PROCESSED", "FAILED"}
    assert schemas["DocumentProcessResponse"]["properties"]["status"]["const"] == "PROCESSED"
    for probe in ("/api/v1/health/db", "/api/v1/health/ai"):
        assert "503" in paths[probe]["get"]["responses"]
