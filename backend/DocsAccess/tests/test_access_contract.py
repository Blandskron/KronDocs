import pytest

from app.config.database import get_session
from app.main import app


def test_liveness_without_database(workflow, monkeypatch):
    def unexpected_session():
        raise AssertionError("Liveness must not open a database session")

    monkeypatch.setitem(app.dependency_overrides, get_session, unexpected_session)
    response = workflow.client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    assert response.headers["cache-control"] == "no-store"


def test_ready_contract(workflow):
    response = workflow.client.get("/api/v1/health/db")
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    paths = app.openapi()["paths"]
    for path in ("/api/v1/health", "/api/v1/health/db"):
        assert set(paths[path]) == {"get"}
        assert not paths[path]["get"].get("security")
    assert set(paths["/api/v1/health/db"]["get"]["responses"]) == {"200", "503"}


@pytest.mark.parametrize("method,path,codes", [
    ("get", "/assigned-to-me", set()),
    ("get", "/managed-by-me", set()),
    ("get", "/notifications", set()),
    ("post", "/notifications/{notification_id}/read", {404, 413}),
    ("post", "/assignments/{assignment_id}/accept", {404, 409, 413}),
    ("post", "/assignments/{assignment_id}/reject", {400, 404, 409, 413}),
    ("post", "/assignments/{assignment_id}/sign", {400, 404, 409, 413}),
    ("post", "/assignments/{assignment_id}/cancel", {404, 409, 413}),
    ("get", "/assignments/{assignment_id}/events", {404}),
    ("post", "/{document_id}/assignments", {400, 404, 413}),
    ("get", "/{document_id}/preview", {206, 400, 404, 415, 416}),
    ("get", "/{document_id}/download", {206, 400, 404, 416}),
    ("get", "/{document_id}/content", {404, 413}),
    ("delete", "/{document_id}", {404, 500}),
    ("get", "/{document_id}/metadata", {404}),
])
def test_private_operation(workflow, method, path, codes):
    url = "/api/v1/documents" + path
    operation = app.openapi()["paths"][url][method]
    assert operation["security"]
    if 206 in codes:
        media = operation["responses"]["200"]["content"]
        assert "application/pdf" in media and "application/json" not in media
        assert "application/octet-stream" in media or path.endswith("/preview")
        assert operation["responses"]["206"]["content"] == media
    assert set(operation["responses"]) == {str(code) for code in {200, 401, 422, 503} | codes}
    assert workflow.client.request(method, url.replace("{assignment_id}", "synthetic")
                                   .replace("{notification_id}", "synthetic")
                                   .replace("{document_id}", "synthetic")).status_code == 401


def test_received_page_is_private(workflow):
    response = workflow.get("assigned-to-me", "recipient")
    assert response.status_code == 200
    assert response.headers["cache-control"] == "private, no-store"
