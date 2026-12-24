import threading

import pytest
from sqlalchemy import text

from app.config import security

ME = "/api/workspace/me/"


def access(client, headers):
    members = client.get("/api/workspace/members/", headers=headers).json()
    return {item["email"].split("@")[0]: item for item in members}


def test_first_admin_is_bootstrapped_once_and_only_by_configured_email(client, identity, database):
    stranger = client.get(ME, headers=identity.sign_in("stranger"))
    assert stranger.status_code == 403 and "espacio activo" in stranger.json()["detail"]

    profile = client.get(ME, headers=identity.sign_in("owner"))
    assert profile.status_code == 200, profile.text
    body = profile.json()
    assert body["is_superadmin"] is True and body["roles"] == ["SUPERADMIN"] and body["active_role"] == "TENANT_ADMIN"
    assert body["tenant_memberships"][0]["tenant_name"] == "Espacio principal"
    assert body["tenant_memberships"][0]["tenant_id"] == body["active_tenant_id"]
    assert (body["first_name"], body["last_name"], body["email"]) == ("owner", "Demo", "owner@example.test")

    # Another subject that later carries the same email does not become an administrator.
    identity.people["second"] = {"sub": "second-subject", "email": "owner@example.test", "name": "Other"}
    assert client.get(ME, headers=identity.sign_in("second")).status_code == 403
    with database.connect() as connection:
        assert connection.scalar(text("SELECT count(*) FROM workspace_principals WHERE is_platform_admin")) == 1
        assert connection.scalar(text("SELECT count(*) FROM tenants")) == 1


def test_concurrent_first_sign_in_creates_one_admin_and_one_tenant(client, identity, database):
    headers, codes = [identity.sign_in("owner") for _ in range(6)], []
    threads = [threading.Thread(target=lambda h=h: codes.append(client.get(ME, headers=h).status_code)) for h in headers]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert codes == [200] * 6
    with database.connect() as connection:
        assert connection.scalar(text("SELECT count(*) FROM tenants")) == 1
        assert connection.scalar(text("SELECT count(*) FROM workspace_principals")) == 1


def test_new_person_waits_for_approval_and_access_follows_membership(client, identity):
    owner, person = identity.sign_in("owner"), identity.sign_in("ana")
    assert client.get(ME, headers=owner).status_code == 200
    for _ in range(2):
        pending = client.get(ME, headers=person)
        assert pending.status_code == 403 and "pendiente" in pending.json()["detail"]
    assert client.get("/api/workspace/members/", headers=person).status_code == 403

    member = access(client, owner)["ana"]
    assert (member["status"], member["role"]) == ("PENDING", "USER")
    url = f"/api/workspace/members/{member['membership_id']}/"
    assert client.patch(url, headers=owner, json={"status": "ACTIVE"}).json()["status"] == "ACTIVE"
    body = client.get(ME, headers=person).json()
    assert body["is_superadmin"] is False and body["roles"] == ["USER"]
    assert "documents.upload" in body["active_permissions"] and "*" not in body["active_permissions"]

    # Revocation applies on the next request, without waiting for the introspection cache.
    client.patch(url, headers=owner, json={"status": "DISABLED"})
    assert "desactivado" in client.get(ME, headers=person).json()["detail"]
    client.patch(url, headers=owner, json={"status": "ACTIVE"})
    principal = f"/api/workspace/principals/{member['principal_id']}/"
    assert client.patch(principal, headers=owner, json={"status": "SUSPENDED"}).status_code == 200
    assert "suspendida" in client.get(ME, headers=person).json()["detail"]
    client.patch(principal, headers=owner, json={"status": "ACTIVE"})

    assert client.delete(url, headers=owner).status_code == 204
    assert "pendiente" in client.get(ME, headers=person).json()["detail"]


def test_group_permissions_reach_the_profile_without_becoming_sharing_groups(client, identity):
    owner = identity.sign_in("owner")
    profile = client.get(ME, headers=owner).json()
    group = client.post("/api/workspace/groups/", headers=owner,
                        json={"name": "Lectura", "permissions": ["use_google_drive"]}).json()
    assert client.post("/api/workspace/user-groups/", headers=owner,
                       json={"user_id": profile["id"], "group_id": group["group_id"]}).status_code == 201
    updated = client.patch(f"/api/workspace/groups/{group['group_id']}/", headers=owner,
                           json={"permissions": ["use_chat"]}).json()
    assert updated["permissions"] == ["use_chat"] and updated["name"] == "Lectura"
    body = client.get(ME, headers=owner).json()
    assert "use_chat" in body["active_permissions"] and "use_google_drive" not in body["active_permissions"]
    assert body["groups"] == [] and body["tenant_memberships"][0]["groups"] == ["Lectura"]

    assignment = client.get("/api/workspace/user-groups/", headers=owner).json()[0]
    assert client.delete(f"/api/workspace/user-groups/{assignment['user_group_id']}/", headers=owner).status_code == 204
    assert client.delete(f"/api/workspace/groups/{group['group_id']}/", headers=owner).status_code == 204
    assert client.get("/api/workspace/groups/", headers=owner).json() == []


def test_only_administrators_and_document_assigners_see_the_people(client, identity):
    owner, person = identity.sign_in("owner"), identity.sign_in("ana")
    client.get(ME, headers=owner)
    client.get(ME, headers=person)
    client.get(ME, headers=identity.sign_in("pending"))
    member = access(client, owner)["ana"]
    client.patch(f"/api/workspace/members/{member['membership_id']}/", headers=owner, json={"status": "ACTIVE"})
    assert client.get(ME, headers=person).status_code == 200
    assert client.get("/api/workspace/members/", headers=person).status_code == 403

    group = client.post("/api/workspace/groups/", headers=owner,
                        json={"name": "Asignación", "permissions": ["assign_documents"]}).json()
    client.post("/api/workspace/user-groups/", headers=owner,
                json={"user_id": member["principal_id"], "group_id": group["group_id"]})
    seen = client.get("/api/workspace/members/", headers=person).json()
    assert {item["status"] for item in seen} == {"ACTIVE"} and len(seen) == 2
    assert len(client.get("/api/workspace/members/", headers=owner).json()) == 3


def test_tenant_admin_cannot_leave_their_tenant_or_change_themselves(client, identity):
    owner = identity.sign_in("owner")
    client.get(ME, headers=owner)
    lead = identity.sign_in("lead")
    client.get(ME, headers=lead)
    member = access(client, owner)["lead"]
    url = f"/api/workspace/members/{member['membership_id']}/"
    client.patch(url, headers=owner, json={"status": "ACTIVE", "role": "TENANT_ADMIN"})

    other = client.post("/api/workspace/tenants/", headers=owner,
                        json={"name": "Otra empresa", "external_org_id": "other-organization"}).json()
    client.get(ME, headers=identity.sign_in("foreign", organization="other-organization"))
    foreign = client.get(f"/api/workspace/members/?tenant_id={other['tenant_id']}", headers=owner).json()[0]

    assert client.patch(url, headers=lead, json={"role": "USER"}).status_code == 409
    assert client.patch(f"/api/workspace/members/{foreign['membership_id']}/", headers=lead,
                        json={"status": "ACTIVE"}).status_code == 404
    assert client.get(f"/api/workspace/members/?tenant_id={other['tenant_id']}", headers=lead).status_code == 403
    assert client.post("/api/workspace/tenants/", headers=lead, json={"name": "Nueva"}).status_code == 403
    assert client.patch(f"/api/workspace/principals/{member['principal_id']}/", headers=lead,
                        json={"is_platform_admin": True}).status_code == 403
    assert [t["name"] for t in client.get("/api/workspace/tenants/", headers=lead).json()] == ["Espacio principal"]
    assert len(client.get("/api/workspace/tenants/", headers=owner).json()) == 2


def test_directory_adds_a_person_before_their_first_sign_in(client, identity):
    owner = identity.sign_in("owner")
    client.get(ME, headers=owner)
    invited = identity.sign_in("invited")
    people = {p["email"]: p for p in client.get("/api/workspace/directory/", headers=owner).json()["members"]}
    assert people["owner@example.test"]["role"] == "TENANT_ADMIN"
    assert people["invited@example.test"]["membership_id"] is None

    payload = {"external_sub": people["invited@example.test"]["external_sub"], "role": "LEADER"}
    assert client.post("/api/workspace/members/", headers=owner, json=payload).status_code == 201
    assert client.post("/api/workspace/members/", headers=owner, json=payload).status_code == 409
    assert client.get(ME, headers=invited).json()["active_role"] == "LEADER"
    unknown = client.post("/api/workspace/members/", headers=owner, json={"external_sub": "nobody"})
    assert unknown.status_code == 404


def test_areas_tenants_and_conflicts(client, identity):
    owner = identity.sign_in("owner")
    tenant = client.get(ME, headers=owner).json()["active_tenant_id"]
    area = client.post("/api/workspace/areas/", headers=owner, json={"name": "Legal"}).json()
    renamed = client.patch(f"/api/workspace/areas/{area['area_id']}/", headers=owner, json={"name": "Jurídica"})
    assert renamed.json()["name"] == "Jurídica"
    me = access(client, owner)["owner"]
    url = f"/api/workspace/members/{me['membership_id']}/"
    assert client.patch(url, headers=owner, json={"area_id": area["area_id"]}).json()["area_name"] == "Jurídica"
    assert client.get(ME, headers=owner).json()["active_area_id"] == area["area_id"]
    assert client.patch(url, headers=owner, json={"area_id": "missing"}).status_code == 400
    assert client.patch(url, headers=owner, json={"role": "OWNER"}).status_code == 400
    assert client.patch(url, headers=owner, json={"unknown": 1}).status_code == 422

    client.post("/api/workspace/groups/", headers=owner, json={"name": "Único"})
    assert client.post("/api/workspace/groups/", headers=owner, json={"name": "Único"}).status_code == 409
    assert client.post("/api/workspace/tenants/", headers=owner,
                       json={"name": "Copia", "external_org_id": identity.organization}).status_code == 409
    closed = client.patch(f"/api/workspace/tenants/{tenant}/", headers=owner, json={"status": "SUSPENDED"})
    assert closed.json()["status"] == "SUSPENDED" and closed.json()["external_org_id"] == identity.organization
    # The platform administrator can still sign in to reactivate it; nobody else can.
    body = client.get(ME, headers=owner).json()
    assert body["active_tenant_id"] is None and body["active_role"] == "SUPERADMIN"
    assert client.get(ME, headers=identity.sign_in("ana")).status_code == 403


@pytest.mark.parametrize("claims", [
    {"active": False}, {"iss": "http://other.test"}, {"aud": "http://other.test"}, {"aud": None},
    {"exp": 1}, {"exp": True}, {"exp": "4102444800"}, {"sub": ""}, {"organization": None},
])
def test_tokens_with_wrong_claims_are_rejected(client, identity, claims):
    response = client.get(ME, headers=identity.sign_in("owner", **claims))
    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"


def test_introspection_is_cached_and_userinfo_is_not_repeated(client, identity):
    headers = identity.sign_in("owner")
    for _ in range(3):
        assert client.get(ME, headers=headers).status_code == 200
    assert [name for name, _ in identity.calls] == ["introspect", "userinfo"]
    assert all("synthetic" not in key for key in security._introspection_cache._store)
