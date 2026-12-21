from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from app.config.security import PrincipalContext, TenantMembershipContext, get_current_principal, get_db_session
from app.domain.ollama_integrations import validate_ollama_base_url
from app.domain.secrets_cipher import SecretDecryptionError, SecretsCipher
from app.main import app


def test_secrets_cipher_roundtrip_and_rotation() -> None:
    key_v1 = "A" * 16 + "B" * 16 + "12345678"
    key_v2 = "C" * 16 + "D" * 16 + "87654321"

    cipher_v1 = SecretsCipher(key_v1, key_id="v1")
    envelope = cipher_v1.encrypt("gsk_test_synthetic_value")
    assert envelope is not None and envelope.startswith("secrets1.v1.")
    assert cipher_v1.decrypt(envelope) == "gsk_test_synthetic_value"

    cipher_v2 = SecretsCipher(key_v2, key_id="v2", previous={"v1": key_v1})
    assert cipher_v2.decrypt(envelope) == "gsk_test_synthetic_value"

    cipher_other = SecretsCipher(key_v2, key_id="v2")
    with pytest.raises(SecretDecryptionError):
        cipher_other.decrypt(envelope)


def test_validate_ollama_base_url_enforces_local_allowlist() -> None:
    assert validate_ollama_base_url("http://ollama:11434/") == "http://ollama:11434"
    assert validate_ollama_base_url("http://127.0.0.1:11434") == "http://127.0.0.1:11434"
    with pytest.raises(ValueError):
        validate_ollama_base_url("http://169.254.169.254/latest/meta-data")
    with pytest.raises(ValueError):
        validate_ollama_base_url("http://user:pass@localhost:11434")


def test_integrations_reject_non_admin_user() -> None:
    principal = PrincipalContext(
        principal_id="u-2",
        is_platform_admin=False,
        active_tenant_id="t-1",
        memberships=(TenantMembershipContext(tenant_id="t-1", role="USER"),),
    )
    mock_session = MagicMock()
    app.dependency_overrides[get_current_principal] = lambda: principal
    app.dependency_overrides[get_db_session] = lambda: mock_session
    try:
        client = TestClient(app)
        assert client.get("/api/integrations/groq/").status_code == 403
        assert client.get("/api/integrations/ai/provider/").status_code == 403
        assert client.get("/api/integrations/ollama/").status_code == 403
    finally:
        app.dependency_overrides.clear()


def test_ollama_pull_rejects_unapproved_model() -> None:
    principal = PrincipalContext(
        principal_id="admin-1",
        is_platform_admin=False,
        active_tenant_id="t-1",
        memberships=(TenantMembershipContext(tenant_id="t-1", role="TENANT_ADMIN"),),
    )
    mock_session = MagicMock()
    tenant_check = MagicMock()
    tenant_check.first.return_value = ("t-1",)
    mock_session.execute.return_value = tenant_check

    app.dependency_overrides[get_current_principal] = lambda: principal
    app.dependency_overrides[get_db_session] = lambda: mock_session
    try:
        client = TestClient(app)
        resp = client.post("/api/integrations/ollama/pull/", json={"model": "untrusted-model:latest"})
        assert resp.status_code == 400
    finally:
        app.dependency_overrides.clear()
