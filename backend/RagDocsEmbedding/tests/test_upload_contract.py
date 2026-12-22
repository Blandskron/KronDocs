"""POST /documents/upload: media types, CORS surface and private failure logs."""

import logging
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError

from app.config.security import require_authenticated_user
from app.interfaces.api.v1.dependencies import get_upload_document
from app.interfaces.api.v1.form_utils import resolve_mime_type
from app.main import app
from app.shared.errors import AppError, UnsupportedMediaType

UPLOADER = {"user_id": 42, "active_tenant_id": None, "active_permissions": ["upload_documents"],
            "email": "persona.sintetica@example.test"}
DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


@pytest.fixture
def client():
    use_case = Mock()
    use_case.execute.return_value = SimpleNamespace(
        document_id="synthetic", filename="nota.md", status=SimpleNamespace(value="PROCESSED"),
        mime_type="text/markdown", storage_path="x_nota.md", metadata={},
    )
    app.dependency_overrides[require_authenticated_user] = lambda: UPLOADER
    app.dependency_overrides[get_upload_document] = lambda: use_case
    yield TestClient(app, raise_server_exceptions=False), use_case
    app.dependency_overrides.clear()


@pytest.mark.parametrize(("declared", "filename", "expected"), [
    ("application/octet-stream", "Nota.MD", "text/markdown"),
    ("", "notas.markdown", "text/markdown"),
    ("text/x-markdown", "nota.md", "text/markdown"),
    ("application/vnd.ms-excel", "datos.csv", "text/csv"),
    ("TEXT/PLAIN; charset=utf-8", "nota.md", "text/plain"),
    ("image/jpg", "foto.JPG", "image/jpeg"),
    (None, "contrato.docx", DOCX),
    ("application/pdf", "sin-extension", "application/pdf"),
])
def test_declared_type_or_extension_decides(declared, filename, expected):
    assert resolve_mime_type(declared, filename) == expected


@pytest.mark.parametrize(("declared", "filename"), [
    ("application/zip", "vault.zip"), ("application/octet-stream", "app.exe"),
    ("", "sin-extension"), ("text/html", "pagina.html"), ("application/json", "datos.json"),
])
def test_unsupported_types_are_refused(declared, filename):
    with pytest.raises(UnsupportedMediaType):
        resolve_mime_type(declared, filename)


def test_unsupported_upload_returns_415_before_storing(client):
    http, use_case = client
    response = http.post("/api/v1/documents/upload", files={"file": ("vault.zip", b"PK", "application/zip")})
    assert response.status_code == 415
    use_case.execute.assert_not_called()


def test_windows_markdown_upload_is_indexed_as_markdown(client, monkeypatch):
    http, use_case = client
    # The former ASYNC_INGEST_ENABLED flag had no runner; it must not leave uploads PENDING.
    monkeypatch.setenv("ASYNC_INGEST_ENABLED", "true")
    response = http.post("/api/v1/documents/upload", files={"file": ("nota.md", b"# Nota", "application/octet-stream")})
    assert response.status_code == 200
    assert use_case.execute.call_args.kwargs["mime_type"] == "text/markdown"
    assert use_case.execute.call_args.kwargs["process"] is True


@pytest.mark.parametrize(("method", "header", "allowed"), [
    ("POST", "authorization,content-type,idempotency-key,x-csrftoken", True),
    ("GET", "authorization", True),
    ("PUT", "authorization", False),
    ("DELETE", "authorization", False),
    ("POST", "x-synthetic-header", False),
])
def test_cors_preflight_matches_web_client(client, method, header, allowed):
    http, _ = client
    response = http.options("/api/v1/documents/upload", headers={
        "Origin": "http://localhost:3000", "Access-Control-Request-Method": method,
        "Access-Control-Request-Headers": header,
    })
    assert (response.status_code == 200) is allowed
    assert "access-control-expose-headers" not in response.headers


def test_database_failure_logs_no_statement_or_parameters(client, caplog):
    http, use_case = client
    orig = SimpleNamespace(sqlstate="23505")
    use_case.execute.side_effect = IntegrityError(
        "INSERT INTO documents ... owner_email", {"owner_email": UPLOADER["email"]}, orig,
    )
    with caplog.at_level(logging.ERROR, logger="app.errors"):
        response = http.post("/api/v1/documents/upload", files={"file": ("nota.md", b"# Nota", "text/markdown")})
    assert response.status_code == 500
    assert response.json() == {"detail": "Database operation failed."}
    assert "sqlstate=23505" in caplog.text and "/upload" in caplog.text
    assert UPLOADER["email"] not in caplog.text and "INSERT" not in caplog.text


def test_unexpected_app_error_is_generic(client, caplog):
    http, use_case = client
    use_case.execute.side_effect = AppError("internal path /app/documents/x_secret.pdf")
    with caplog.at_level(logging.ERROR, logger="app.errors"):
        response = http.post("/api/v1/documents/upload", files={"file": ("nota.md", b"# Nota", "text/markdown")})
    assert response.status_code == 500
    assert response.json() == {"detail": "Application operation failed."}
    assert "AppError" in caplog.text and "x_secret" not in caplog.text


def test_upload_openapi_documents_failure_codes():
    responses = app.openapi()["paths"]["/api/v1/documents/upload"]["post"]["responses"]
    assert {"200", "409", "413", "415", "422"} <= set(responses)
