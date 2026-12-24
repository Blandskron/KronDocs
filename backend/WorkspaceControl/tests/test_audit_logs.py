from datetime import datetime, timezone
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from app.config.security import PrincipalContext, TenantMembershipContext, get_current_principal, get_db_session
from app.domain.audit import sanitize_audit_metadata
from app.main import app


def test_sanitize_audit_metadata_strips_nested_sensitive_keys() -> None:
    raw = {
        "provider": "groq",
        "api_key": "gsk_secret",
        "nested": {"password": "pw", "safe": "ok", "secrets_encrypted": "secrets1.v1.xyz"},
        "token": "abc",
    }
    assert sanitize_audit_metadata(raw) == {"provider": "groq", "nested": {"safe": "ok"}}


def test_audit_logs_forbidden_for_standard_user() -> None:
    principal = PrincipalContext(
        principal_id="user-1",
        is_platform_admin=False,
        memberships=(TenantMembershipContext(tenant_id="t1", role="USER"),),
    )
    mock_session = MagicMock()
    app.dependency_overrides[get_current_principal] = lambda: principal
    app.dependency_overrides[get_db_session] = lambda: mock_session
    try:
        client = TestClient(app)
        resp = client.get("/api/audit-logs/")
        assert resp.status_code == 403
        assert resp.headers.get("cache-control") == "no-store"
    finally:
        app.dependency_overrides.clear()


def test_audit_logs_scoped_for_tenant_admin() -> None:
    principal = PrincipalContext(
        principal_id="admin-1",
        is_platform_admin=False,
        memberships=(TenantMembershipContext(tenant_id="tenant-a", role="TENANT_ADMIN"),),
    )
    mock_session = MagicMock()
    count_result = MagicMock()
    count_result.scalar_one.return_value = 1

    rows_result = MagicMock()
    rows_result.mappings.return_value.all.return_value = [
        {
            "audit_id": "a1",
            "tenant_id": "tenant-a",
            "actor_user_id": "admin-1",
            "action": "ai_settings_write",
            "resource_type": "tenant_integration",
            "resource_id": "int-1",
            "target_user_id": None,
            "metadata": {"provider": "groq", "api_key": "should-be-stripped"},
            "created_at": datetime(2026, 12, 21, 12, 0, tzinfo=timezone.utc),
        }
    ]
    mock_session.execute.side_effect = [count_result, rows_result]

    app.dependency_overrides[get_current_principal] = lambda: principal
    app.dependency_overrides[get_db_session] = lambda: mock_session
    try:
        client = TestClient(app)
        resp = client.get("/api/audit-logs/?action=ai_settings_write&limit=500&offset=-3")
        assert resp.status_code == 200
        assert resp.headers.get("cache-control") == "no-store"
        body = resp.json()
        assert body["total"] == 1
        assert body["limit"] == 100
        assert body["offset"] == 0
        assert body["items"][0]["metadata"] == {"provider": "groq"}
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize(("query", "direction"), [("", "DESC"), ("?order=asc", "ASC"), ("?order=desc", "DESC")])
def test_audit_logs_are_ordered_by_date(query: str, direction: str) -> None:
    session = MagicMock()
    session.execute.return_value.scalar_one.return_value = 1
    session.execute.return_value.mappings.return_value.all.return_value = []
    app.dependency_overrides[get_current_principal] = lambda: PrincipalContext(principal_id="a", is_platform_admin=True)
    app.dependency_overrides[get_db_session] = lambda: session
    try:
        assert TestClient(app).get(f"/api/audit-logs/{query}").status_code == 200
        assert f"ORDER BY created_at {direction}, audit_id {direction}" in str(session.execute.call_args.args[0])
        assert TestClient(app).get("/api/audit-logs/?order=created_at;--").status_code == 422
    finally:
        app.dependency_overrides.clear()
