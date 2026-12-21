from pathlib import Path

import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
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


def _write_rsa_public_key(path: Path) -> Path:
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    pem = private_key.public_key().public_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    )
    path.write_bytes(pem)
    return path


def test_health_endpoint_returns_ok():
    client = TestClient(app)
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_health_db_succeeds_with_valid_key_and_tables(tmp_path: Path):
    key_path = _write_rsa_public_key(tmp_path / "public.pem")
    dummy_session = _DummySession()
    app.dependency_overrides[get_session] = lambda: dummy_session
    app.dependency_overrides[get_settings] = lambda: Settings(
        auth_provider="legacy",
        auth_jwt_public_key_path=str(key_path),
    )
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


def test_health_db_returns_503_when_public_key_missing(tmp_path: Path):
    dummy_session = _DummySession()
    app.dependency_overrides[get_session] = lambda: dummy_session
    app.dependency_overrides[get_settings] = lambda: Settings(
        auth_provider="legacy",
        auth_jwt_public_key_path=str(tmp_path / "missing.pem"),
    )
    try:
        client = TestClient(app)
        response = client.get("/api/v1/health/db")
        assert response.status_code == 503
        assert response.json()["detail"] == "Workspace control dependencies are unavailable."
    finally:
        app.dependency_overrides.clear()


def test_settings_rejects_invalid_auth_provider_and_pool_bounds():
    with pytest.raises(ValidationError):
        Settings(auth_provider="dual")  # type: ignore[arg-type]
    with pytest.raises(ValidationError):
        Settings(db_pool_min_size=10, db_pool_max_size=2)
