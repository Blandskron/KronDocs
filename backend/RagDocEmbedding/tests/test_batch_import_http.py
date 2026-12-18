"""HTTP boundary of POST /documents/import-batch."""

from asyncio import run
from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient

from app.config.security import require_authenticated_user
from app.interfaces.api import upload_limits
from app.interfaces.api.v1.dependencies import get_upload_document
from app.interfaces.api.v1.routes import document_routes
from app.main import app

UPLOADER = {"user_id": 42, "active_tenant_id": None, "active_permissions": ["upload_documents"]}


@pytest.fixture
def client():
    upload = Mock()
    app.dependency_overrides[require_authenticated_user] = lambda: UPLOADER
    app.dependency_overrides[get_upload_document] = lambda: upload
    yield TestClient(app), upload
    app.dependency_overrides.clear()


@pytest.mark.parametrize("declared", [True, False])
def test_batch_body_limit_applies_before_parsing(monkeypatch, declared):
    monkeypatch.setattr(upload_limits, "MAX_BATCH_BODY_BYTES", 200)
    headers = [(b"content-type", b"multipart/form-data; boundary=fixture")]
    if declared:
        headers.append((b"content-length", b"300"))
    scope = {
        "type": "http", "method": "POST", "path": "/api/v1/documents/import-batch",
        "root_path": "", "headers": headers, "query_string": b"",
    }
    parts = iter([
        {"type": "http.request", "body": (
            b'--fixture\r\nContent-Disposition: form-data; name="files"; filename="x.md"\r\n\r\n'
        ), "more_body": True},
        {"type": "http.request", "body": b"x" * 250, "more_body": False},
    ])
    sent = []

    async def receive():
        return next(parts)

    async def send(message):
        sent.append(message)

    run(app(scope, receive, send))
    assert sent[0]["status"] == 413


def test_oversized_archive_is_rejected_not_truncated(client, monkeypatch):
    http, upload = client
    monkeypatch.setattr(document_routes, "MAX_BATCH_ARCHIVE_BYTES", 16)
    response = http.post(
        "/api/v1/documents/import-batch",
        files={"files": ("vault.zip", b"PK" + b"\x00" * 20, "application/zip")},
    )
    assert response.status_code == 413
    upload.execute.assert_not_called()


def test_batch_response_contract(client):
    http, upload = client
    upload._document_writer = None
    upload.execute.return_value = Mock(document_id="doc-1")
    response = http.post(
        "/api/v1/documents/import-batch",
        files=[("files", ("nota.md", b"# Nota", "text/markdown")), ("files", ("app.exe", b"MZ", "application/octet-stream"))],
        data={"process": "false"},
    )
    assert response.status_code == 200
    body = response.json()
    assert {key: body[key] for key in ("created", "reused", "rejected", "failed")} == {
        "created": 1, "reused": 0, "rejected": 1, "failed": 0,
    }
    assert body["items"][1] == {"path_rel": "app.exe", "status": "rejected", "document_id": None, "reason": "UNSUPPORTED_EXTENSION"}
    schema = app.openapi()["paths"]["/api/v1/documents/import-batch"]["post"]["responses"]
    assert {"200", "409", "413"} <= set(schema)
