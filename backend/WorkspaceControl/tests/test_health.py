import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.config.database import get_session
from app.config.settings import Settings, get_settings
from app.main import app


class _DummySession:
    def __init__(self, *, fail: bool = False) -> None:
        self.fail = fail
        self.queries: list[str] = []

    def execute(self, statement):
        if self.fail:
            raise OSError("db unreachable")
        self.queries.append(str(statement))
        return None


def test_health_endpoint_returns_ok():
    client = TestClient(app)
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_health_db_succeeds_with_kroniam_client_and_tables(settings):
    dummy_session = _DummySession()
    app.dependency_overrides[get_session] = lambda: dummy_session
    app.dependency_overrides[get_settings] = lambda: settings
    try:
        client = TestClient(app)
        response = client.get("/api/v1/health/db")
        assert response.status_code == 200
        assert response.json() == {"status": "ok"}
        assert any("public.workspace_principals" in q for q in dummy_session.queries)
        assert any("public.tenant_integrations" in q for q in dummy_session.queries)
        assert any("public.audit_logs" in q for q in dummy_session.queries)
    finally:
        app.dependency_overrides.clear()


def test_health_db_returns_503_without_kroniam_client():
    dummy_session = _DummySession()
    app.dependency_overrides[get_session] = lambda: dummy_session
    app.dependency_overrides[get_settings] = lambda: Settings(kroniam_issuer="http://kroniam.test")
    try:
        client = TestClient(app)
        response = client.get("/api/v1/health/db")
        assert response.status_code == 503
        assert response.json()["detail"] == "Workspace control dependencies are unavailable."
    finally:
        app.dependency_overrides.clear()


def test_settings_rejects_invalid_pool_bounds():
    with pytest.raises(ValidationError):
        Settings(db_pool_min_size=10, db_pool_max_size=2)
