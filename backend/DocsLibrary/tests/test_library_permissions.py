import json
from os import environ
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from identity_support import bearer
from app.config.database import get_session
from app.main import app


def authorization(records, user_id="42", **claims):
    return bearer(user_id, **{"active_tenant_id": records[4], **claims})


@pytest.fixture
def records(configured_client, monkeypatch):
    client, _ = configured_client
    engine = create_engine(environ["LIBRARY_TEST_DATABASE_URL"])
    tenant, foreign_tenant = uuid4().hex, uuid4().hex
    kinds = (
        "owned", "legacy_owner", "owner_conflict", "empty_owner", "tenant_conflict", "legacy_tenant",
        "group", "foreign_group", "global_group", "legacy_group", "assigned", "managed", "cancelled", "expired",
        "private", "nonprocessed",
    )
    documents = {kind: uuid4().hex for kind in kinds}
    folders = {kind: uuid4().hex for kind in ("mine", "empty", "child", "foreign", "foreign_child")}
    try:
        with engine.connect() as connection:
            transaction = connection.begin()
            try:
                with Session(bind=connection, join_transaction_mode="create_savepoint") as session:
                    session.execute(text("INSERT INTO tenants (tenant_id, name) VALUES (:id, 'Synthetic LIB003')"), [
                        {"id": tenant}, {"id": foreign_tenant},
                    ])
                    for kind, document_id in documents.items():
                        metadata = {
                            "owned": {"owner_user_id": "43"}, "legacy_owner": {"owner_user_id": 42},
                            "owner_conflict": {"owner_user_id": "42"}, "empty_owner": {"owner_user_id": "42"},
                            "tenant_conflict": {"tenant_id": tenant}, "legacy_tenant": {"tenant_id": tenant},
                            "group": {"owner_groups": ["readers"]}, "foreign_group": {"owner_groups": ["readers"]},
                            "global_group": {"owner_groups": ["readers"]},
                            "legacy_group": {"tenant_id": tenant, "owner_groups": ["readers"]},
                        }.get(kind, {})
                        session.execute(text("""
                            INSERT INTO documents (document_id, tenant_id, owner_user_id, filename, storage_path, mime_type, status, metadata)
                            VALUES (:id, :tenant, :owner, :filename, 'synthetic-lib003.txt', 'text/plain', :status, CAST(:metadata AS jsonb))
                        """), {
                            "id": document_id,
                            "tenant": foreign_tenant if kind in ("tenant_conflict", "foreign_group") else (
                                None if kind in ("legacy_tenant", "global_group", "legacy_group") else tenant),
                            "owner": "42" if kind in ("owned", "nonprocessed") else (
                                None if kind == "legacy_owner" else "" if kind == "empty_owner" else "43"),
                            "filename": f"{kind}.txt", "status": "PENDING" if kind == "nonprocessed" else "PROCESSED",
                            "metadata": json.dumps(metadata),
                        })
                    session.execute(text("""
                        INSERT INTO document_embeddings (document_id, chunk_index, chunk_content, embedding)
                        VALUES (:id, 0, 'Synthetic fragment', array_fill(1.0::real, ARRAY[384])::vector)
                    """), [{"id": identifier} for identifier in documents.values()])
                    session.execute(text("INSERT INTO document_folders (folder_id, name, parent_folder_id, owner_user_id) VALUES (:id, :name, :parent, :owner)"), [
                        {"id": identifier, "name": f"Synthetic {kind}",
                         "parent": folders["mine"] if kind == "child" else folders["foreign"] if kind == "foreign_child" else None,
                         "owner": "43" if kind in ("foreign", "foreign_child") else "42"}
                        for kind, identifier in folders.items()
                    ])
                    session.execute(text("INSERT INTO document_folder_items (folder_id, document_id, owner_user_id) VALUES (:folder, :document, :owner)"), [
                        *[{"folder": folders["mine"], "document": identifier, "owner": "42"} for identifier in documents.values()],
                        {"folder": folders["foreign"], "document": documents["owned"], "owner": "43"},
                    ])
                    session.execute(text("INSERT INTO document_favorites (document_id, owner_user_id) VALUES (:id, '42')"), [
                        {"id": identifier} for identifier in documents.values()
                    ])
                    session.execute(text("""
                        INSERT INTO document_assignments (document_id, tenant_id, assigned_to_user_id, assigned_by_user_id, status)
                        VALUES (:id, :tenant, :recipient, :sender, :status)
                    """), [
                        {"id": documents[kind], "tenant": tenant, "recipient": recipient, "sender": sender, "status": status}
                        for kind, recipient, sender, status in (
                            ("assigned", "42", "43", "PENDING"), ("managed", "43", "42", "VIEWED"),
                            ("managed", "44", "42", "ACCEPTED"), ("cancelled", "42", "43", "CANCELLED"),
                            ("expired", "43", "42", "EXPIRED"),
                        )
                    ])
                    monkeypatch.setitem(app.dependency_overrides, get_session, lambda: session)
                    yield client, session, documents, folders, tenant, foreign_tenant
            finally:
                transaction.rollback()
    finally:
        engine.dispose()


BASE = {"owned", "legacy_owner", "assigned", "managed", "nonprocessed"}
ALL = BASE | {"owner_conflict", "empty_owner", "tenant_conflict", "legacy_tenant", "group", "foreign_group",
              "global_group", "legacy_group", "cancelled", "expired", "private"}


@pytest.mark.parametrize("actor,expected", [
    ("reader", BASE), ("group_without_membership", BASE),
    ("group_member", BASE | {"group", "legacy_group"}),
    ("tenant_admin", ALL - {"tenant_conflict", "foreign_group", "global_group"}),
    ("foreign_admin", {"tenant_conflict", "foreign_group"}),
    ("superadmin", ALL - {"tenant_conflict", "foreign_group", "global_group"}),
])
def test_all_lists_and_counts_use_one_document_policy(records, actor, expected):
    client, _, documents, folders, tenant, foreign = records
    claims = {
        "group_without_membership": {"groups": ["readers"]},
        "group_member": {"groups": ["readers"], "tenant_memberships": [{"tenant_id": tenant, "role": "USER"}]},
        "tenant_admin": {"tenant_memberships": [{"tenant_id": tenant, "role": "TENANT_ADMIN"}]},
        "foreign_admin": {"active_tenant_id": foreign, "tenant_memberships": [{"tenant_id": foreign, "role": "TENANT_ADMIN"}]},
        "superadmin": {"is_superadmin": True},
    }.get(actor, {})
    headers = authorization(records, **claims)
    expected_ids = {documents[kind] for kind in expected}
    for path in ("/library/recent?limit=100", "/library/favorites", f"/folders/{folders['mine']}/documents"):
        response = client.get(f"/api/v1{path}", headers=headers)
        assert response.status_code == 200
        rows = response.json()["items"]
        assert {row["document_id"] for row in rows} == expected_ids - (
            {documents["nonprocessed"]} if path.startswith("/library/recent") else set())
        assert all(row["chunk_count"] == 1 for row in rows)
        assert all(set(row) == {"document_id", "filename", "mime_type", "status", "chunk_count", "updated_at", "is_favorite"} for row in rows)
    rows = client.get("/api/v1/folders", headers=headers).json()["items"]
    assert {row["folder_id"] for row in rows} == {folders["mine"], folders["empty"]}
    assert next(row["document_count"] for row in rows if row["folder_id"] == folders["mine"]) == len(expected_ids)
    assert next(row["document_count"] for row in rows if row["folder_id"] == folders["empty"]) == 0


@pytest.mark.parametrize("status", ["CANCELLED", "EXPIRED"])
@pytest.mark.parametrize("kind", ["assigned", "managed"])
def test_revocation_is_visible_in_each_subsequent_request(records, kind, status):
    client, session, documents, folders, _, _ = records
    headers = authorization(records)
    identifier = documents[kind]
    path = f"/api/v1/folders/{folders['mine']}/documents"
    assert identifier in {row["document_id"] for row in client.get(path, headers=headers).json()["items"]}
    session.execute(text("UPDATE document_assignments SET status = :status WHERE document_id = :id"), {"status": status, "id": identifier})
    for path in (path, "/api/v1/library/favorites", "/api/v1/library/recent?limit=100"):
        assert identifier not in {row["document_id"] for row in client.get(path, headers=headers).json()["items"]}
    rows = client.get("/api/v1/folders", headers=headers).json()["items"]
    assert next(row["document_count"] for row in rows if row["folder_id"] == folders["mine"]) == len(BASE) - 1


@pytest.mark.parametrize("superadmin", [False, True])
def test_folders_remain_private(records, superadmin):
    client, session, documents, folders, _, _ = records
    headers = authorization(records, is_superadmin=superadmin)
    for identifier in (folders["foreign"], uuid4().hex):
        response = client.get(f"/api/v1/folders/{identifier}/documents", headers=headers)
        assert response.status_code == 404 and response.json() == {"detail": "Folder not found."}
        response = client.get(f"/api/v1/folders?parent_folder_id={identifier}", headers=headers)
        assert response.status_code == 404 and response.json() == {"detail": "Folder not found."}
    response = client.delete(f"/api/v1/folders/{folders['foreign']}/documents/{documents['private']}", headers=headers)
    assert response.json() == {"deleted": False}
    assert session.scalar(text("SELECT count(*) FROM document_folder_items WHERE folder_id=:id AND owner_user_id='42'"), {"id": folders["foreign"]}) == 0
    assert client.patch(f"/api/v1/folders/{folders['foreign']}", json={"name": "Forbidden"}, headers=headers).status_code == 404
    assert client.delete(f"/api/v1/folders/{folders['foreign']}", headers=headers).json() == {"deleted": False}


def test_owner_parent_and_superadmin_item_owner_are_checked(records):
    client, _, documents, folders, _, _ = records
    response = client.get(f"/api/v1/folders?parent_folder_id={folders['mine']}", headers=authorization(records))
    assert {row["folder_id"] for row in response.json()["items"]} == {folders["child"]}
    headers = authorization(records, user_id=43, is_superadmin=True)
    response = client.get(f"/api/v1/folders/{folders['foreign']}/documents", headers=headers)
    assert {row["document_id"] for row in response.json()["items"]} == {documents["owned"]}
    rows = client.get("/api/v1/folders", headers=headers).json()["items"]
    assert {row["folder_id"] for row in rows} == {folders["foreign"]}
    assert rows[0]["document_count"] == 1
    headers = authorization(records, user_id=43)
    assert client.get(f"/api/v1/folders/{folders['foreign']}/documents", headers=headers).json()["items"] == []
    assert client.get("/api/v1/folders", headers=headers).json()["items"][0]["document_count"] == 0


@pytest.mark.parametrize("kind", ["private", "cancelled", "expired", "owner_conflict", "foreign_group"])
def test_inaccessible_document_cannot_be_added_or_moved(records, kind):
    client, session, documents, folders, _, _ = records
    headers = authorization(records)
    identifier = documents[kind]
    response = client.post(f"/api/v1/folders/{folders['empty']}/documents/{identifier}", headers=headers)
    assert response.json() == {"deleted": False}
    assert client.patch(f"/api/v1/library/documents/{identifier}/folder", json={"folder_id": folders["empty"]}, headers=headers).status_code == 404
    assert client.post(f"/api/v1/library/favorites/{identifier}", headers=headers).json() == {"count": 0}
    assert session.scalar(text("SELECT count(*) FROM document_folder_items WHERE folder_id=:id"), {"id": folders["empty"]}) == 0
    assert session.scalar(text("SELECT count(*) FROM document_folder_items WHERE folder_id=:folder AND document_id=:doc"), {
        "folder": folders["mine"], "doc": identifier,
    }) == 1


def test_revoked_markers_can_be_removed_without_read_access(records):
    client, session, documents, folders, _, _ = records
    headers = authorization(records)
    identifier = documents["cancelled"]
    assert client.delete(f"/api/v1/library/favorites/{identifier}", headers=headers).json() == {"count": 1}
    assert client.delete(f"/api/v1/folders/{folders['mine']}/documents/{identifier}", headers=headers).json() == {"deleted": True}
    assert session.scalar(text("SELECT count(*) FROM document_favorites WHERE document_id=:id AND owner_user_id='42'"), {"id": identifier}) == 0
    assert session.scalar(text("SELECT count(*) FROM documents WHERE document_id=:id"), {"id": identifier}) == 1


def test_private_folder_creation_and_association_positive_paths(records):
    client, session, documents, folders, _, _ = records
    headers = authorization(records)
    created = client.post("/api/v1/folders", json={"name": "Synthetic created", "parent_folder_id": folders["mine"]}, headers=headers)
    assert created.status_code == 201 and created.json()["owner_user_id"] == "42"
    assert client.patch(f"/api/v1/folders/{created.json()['folder_id']}", json={"name": "Synthetic renamed"}, headers=headers).status_code == 200
    assert client.post("/api/v1/folders", json={"name": "Forbidden", "parent_folder_id": folders["foreign"]}, headers=headers).status_code == 404
    identifier, destination = documents["owned"], created.json()["folder_id"]
    assert client.post(f"/api/v1/folders/{destination}/documents/{identifier}", headers=headers).json() == {"deleted": True}
    assert client.patch(f"/api/v1/library/documents/{identifier}/folder", json={"folder_id": folders["empty"]}, headers=headers).json() == {"success": True}
    assert session.scalars(text("SELECT folder_id FROM document_folder_items WHERE document_id=:id AND owner_user_id='42'"), {"id": identifier}).all() == [folders["empty"]]
    assert client.delete(f"/api/v1/folders/{folders['empty']}", headers=headers).json() == {"deleted": True}
    assert session.scalar(text("SELECT count(*) FROM documents WHERE document_id=:id"), {"id": identifier}) == 1


@pytest.fixture
def areas(records):
    _, session, _, _, tenant, foreign = records
    identifiers = {"legal": uuid4().hex, "sales": uuid4().hex, "foreign": uuid4().hex}
    session.execute(text("INSERT INTO tenant_areas (area_id, tenant_id, name) VALUES (:id, :tenant, :name)"), [
        {"id": identifier, "tenant": foreign if name == "foreign" else tenant, "name": name}
        for name, identifier in identifiers.items()
    ])
    return identifiers


def member(user_id, tenant, area, **claims):
    """Profile as WorkspaceControl sends it: no top-level groups, the area comes from the membership."""
    return bearer(user_id, **{
        "active_tenant_id": tenant, "active_area_id": area, "groups": [],
        "tenant_memberships": [{"tenant_id": tenant, "role": "USER", "area_id": area}], **claims,
    })


def test_area_folder_is_listed_only_for_the_same_area_of_the_same_tenant(records, areas):
    client, session, _, _, tenant, foreign = records
    legal = areas["legal"]
    created = client.post("/api/v1/folders", json={"name": "Shared", "visibility": "area", "area_id": legal},
                          headers=member("50", tenant, legal))
    assert created.status_code == 201
    assert (created.json()["area_id"], created.json()["metadata"]["tenant_id"]) == (legal, tenant)
    identifier = created.json()["folder_id"]

    def sees(headers):
        response = client.get("/api/v1/folders?limit=100", headers=headers)
        assert response.status_code == 200
        return identifier in {row["folder_id"] for row in response.json()["items"]}

    assert sees(member("51", tenant, legal))
    assert not sees(member("51", tenant, areas["sales"]))
    assert not sees(member("51", tenant, None))
    assert not sees(member("51", foreign, areas["foreign"]))
    # Inconsistent profiles never widen access.
    assert not sees(member("51", foreign, legal))
    assert not sees(member("51", tenant, areas["sales"], active_area_id=legal))
    assert not sees(member("51", tenant, legal, tenant_memberships=[]))
    assert not sees(member("51", tenant, legal, active_tenant_id=foreign))
    assert not sees(member("51", tenant, areas["sales"], groups=[legal]))
    # Listing a shared folder does not grant its content or its administration.
    reader = member("51", tenant, legal)
    assert client.get(f"/api/v1/folders/{identifier}/documents", headers=reader).status_code == 404
    assert client.patch(f"/api/v1/folders/{identifier}", json={"name": "Taken"}, headers=reader).status_code == 404
    # The database clears area_id when the area is deleted.
    session.execute(text("DELETE FROM tenant_areas WHERE area_id = :id"), {"id": legal})
    session.expire_all()
    assert not sees(reader)
    assert sees(member("50", tenant, None))


def test_company_folder_stays_visible_across_areas_but_not_tenants(records, areas):
    client, _, _, _, tenant, foreign = records
    created = client.post("/api/v1/folders", json={"name": "Company", "visibility": "company"},
                          headers=member("50", tenant, areas["legal"]))
    identifier = created.json()["folder_id"]
    for headers, expected in ((member("51", tenant, areas["sales"]), True), (member("51", tenant, None), True),
                              (member("51", foreign, areas["foreign"]), False)):
        rows = client.get("/api/v1/folders", headers=headers).json()["items"]
        assert (identifier in {row["folder_id"] for row in rows}) is expected


@pytest.mark.parametrize("own,requested", [("legal", "sales"), ("legal", "foreign"), ("legal", None), (None, "legal")])
def test_a_folder_can_only_be_shared_with_the_active_area(records, areas, own, requested):
    client, session, _, _, tenant, _ = records
    headers = member("50", tenant, areas.get(own))
    sharing = {"visibility": "area", "area_id": areas.get(requested)}
    assert client.post("/api/v1/folders", json={"name": "Rejected", **sharing}, headers=headers).status_code == 400
    folder = client.post("/api/v1/folders", json={"name": "Mine"}, headers=headers).json()["folder_id"]
    session.commit()
    assert client.patch(f"/api/v1/folders/{folder}", json=sharing, headers=headers).status_code == 400
    session.rollback()
    rows = client.get("/api/v1/folders", headers=headers).json()["items"]
    assert [(row["name"], row["visibility"], row["area_id"]) for row in rows] == [("Mine", "private", None)]


def test_an_owned_folder_can_be_shared_later_with_the_active_area(records, areas):
    client, _, _, _, tenant, _ = records
    legal = areas["legal"]
    owner, reader = member("50", tenant, legal), member("51", tenant, legal)
    folder = client.post("/api/v1/folders", json={"name": "Later"}, headers=owner).json()["folder_id"]
    path = f"/api/v1/folders/{folder}"
    assert client.patch(path, json={"visibility": "area", "area_id": legal}, headers=owner).status_code == 200
    assert [row["folder_id"] for row in client.get("/api/v1/folders", headers=reader).json()["items"]] == [folder]
    assert client.patch(path, json={"visibility": "private"}, headers=owner).json()["area_id"] is None
    assert client.get("/api/v1/folders", headers=reader).json()["items"] == []
