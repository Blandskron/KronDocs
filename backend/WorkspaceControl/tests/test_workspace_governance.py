from unittest.mock import MagicMock

from fastapi.testclient import TestClient

from app.config.security import PrincipalContext, TenantMembershipContext, get_current_principal, get_db_session
from app.main import app


def test_workspace_areas_reject_non_member() -> None:
    principal = PrincipalContext(
        principal_id="u-1",
        is_platform_admin=False,
        active_tenant_id="tenant-other",
        memberships=(TenantMembershipContext(tenant_id="tenant-a", role="USER"),),
    )
    mock_session = MagicMock()
    app.dependency_overrides[get_current_principal] = lambda: principal
    app.dependency_overrides[get_db_session] = lambda: mock_session
    try:
        client = TestClient(app)
        resp = client.get("/api/workspace/areas/?tenant_id=tenant-other")
        assert resp.status_code == 403
    finally:
        app.dependency_overrides.clear()


def test_workspace_group_creation_rejects_invalid_permission() -> None:
    principal = PrincipalContext(
        principal_id="admin-1",
        is_platform_admin=False,
        active_tenant_id="tenant-a",
        memberships=(TenantMembershipContext(tenant_id="tenant-a", role="TENANT_ADMIN"),),
    )
    mock_session = MagicMock()
    app.dependency_overrides[get_current_principal] = lambda: principal
    app.dependency_overrides[get_db_session] = lambda: mock_session
    try:
        client = TestClient(app)
        resp = client.post(
            "/api/workspace/groups/",
            json={"name": "Custom", "permissions": ["non_existent_perm"]},
        )
        assert resp.status_code == 400
    finally:
        app.dependency_overrides.clear()
