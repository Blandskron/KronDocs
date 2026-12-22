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


def test_workspace_members_lists_principals_for_member() -> None:
    principal = PrincipalContext(
        principal_id="u-1",
        is_platform_admin=False,
        active_tenant_id="tenant-a",
        memberships=(TenantMembershipContext(tenant_id="tenant-a", role="USER"),),
    )
    mock_session = MagicMock()
    rows_res = MagicMock()
    rows_res.mappings.return_value.all.return_value = [
        {
            "membership_id": "m-1",
            "tenant_id": "tenant-a",
            "user_id": "550e8400-e29b-41d4-a716-446655440000",
            "area_id": None,
            "role": "TENANT_ADMIN",
            "status": "ACTIVE",
            "email": "admin@krondocs.local",
            "display_name": "KronDocs Admin",
            "principal_status": "ACTIVE",
        }
    ]
    mock_session.execute.return_value = rows_res
    app.dependency_overrides[get_current_principal] = lambda: principal
    app.dependency_overrides[get_db_session] = lambda: mock_session
    try:
        client = TestClient(app)
        resp = client.get("/api/workspace/members/")
        assert resp.status_code == 200
        body = resp.json()
        assert len(body) == 1
        assert body[0]["principal_id"] == "550e8400-e29b-41d4-a716-446655440000"
    finally:
        app.dependency_overrides.clear()


def test_sync_organization_rejects_non_admin() -> None:
    principal = PrincipalContext(
        principal_id="u-1",
        is_platform_admin=False,
        active_tenant_id="tenant-a",
        memberships=(TenantMembershipContext(tenant_id="tenant-a", role="USER"),),
    )
    mock_session = MagicMock()
    app.dependency_overrides[get_current_principal] = lambda: principal
    app.dependency_overrides[get_db_session] = lambda: mock_session
    try:
        client = TestClient(app)
        resp = client.post(
            "/api/workspace/organizations/sync/",
            json={"external_org_id": "org-uuid-1", "name": "Acme Corp"},
        )
        assert resp.status_code == 403
    finally:
        app.dependency_overrides.clear()


def test_workspace_directory_returns_local_members_in_legacy_mode() -> None:
    principal = PrincipalContext(
        principal_id="u-1",
        is_platform_admin=False,
        active_tenant_id="tenant-a",
        memberships=(TenantMembershipContext(tenant_id="tenant-a", role="USER"),),
    )
    mock_session = MagicMock()
    rows_res = MagicMock()
    rows_res.mappings.return_value.all.return_value = [
        {
            "membership_id": "m-1",
            "tenant_id": "tenant-a",
            "user_id": "u-1",
            "area_id": None,
            "role": "USER",
            "status": "ACTIVE",
            "email": "user@krondocs.local",
            "display_name": "Demo User",
            "principal_status": "ACTIVE",
        }
    ]
    mock_session.execute.return_value = rows_res
    app.dependency_overrides[get_current_principal] = lambda: principal
    app.dependency_overrides[get_db_session] = lambda: mock_session
    try:
        client = TestClient(app)
        resp = client.get("/api/workspace/directory/")
        assert resp.status_code == 200
        body = resp.json()
        assert body["source"] == "local"
        assert len(body["members"]) == 1
        assert body["members"][0]["source"] == "local"
    finally:
        app.dependency_overrides.clear()
