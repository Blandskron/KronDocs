from os import environ
from uuid import uuid4

import jwt
import psycopg
import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.config.settings import get_settings
from app.config.database import get_session
from app.main import app
from database_support import SQL_ROOT, execute_script


@pytest.fixture
def runtime(configured_client, signing_key):
    client, _ = configured_client
    admin = create_engine(environ["LIBRARY_TEST_DATABASE_URL"])
    engine = create_engine(get_settings().database_url)
    owner = str(int(uuid4().hex[:12], 16))
    identifier, foreign = uuid4().hex, uuid4().hex
    folders = []
    try:
        with admin.begin() as connection:
            for doc, user in ((identifier, owner), (foreign, "43")):
                connection.execute(text("""INSERT INTO documents(document_id,owner_user_id,filename,storage_path,mime_type,status)
                    VALUES (:id,:owner,'Synthetic runtime.txt','lib008-synthetic.txt','text/plain','PROCESSED')"""), {"id": doc, "owner": user})
        token = jwt.encode({"user_id": int(owner), "exp": 4102444800, "token_type": "access"}, signing_key, algorithm="RS256")
        client.headers["Authorization"] = f"Bearer {token}"
        yield client, engine, admin, owner, identifier, foreign, folders
    finally:
        with admin.begin() as connection:
            connection.execute(text("DELETE FROM documents WHERE document_id IN (:id,:foreign)"), {"id": identifier, "foreign": foreign})
            for folder_id in reversed(folders):
                connection.execute(text("DELETE FROM document_folders WHERE folder_id=:id"), {"id": folder_id})
        engine.dispose()
        admin.dispose()


def test_real_login_can_complete_the_http_library_workflow(runtime):
    client, engine, _, owner, identifier, foreign, folders = runtime
    with engine.connect() as connection:
        assert connection.scalar(text("SELECT session_user")) == "document_library_runtime"
        assert connection.scalar(text("SELECT current_user")) == "document_library_runtime"
    assert client.get("/api/v1/health/db").status_code == 200
    root = client.post("/api/v1/folders", json={"name": "Synthetic root"})
    assert root.status_code == 201, root.text
    assert root.headers["cache-control"] == "private, no-store"
    root_id = root.json()["folder_id"]
    folders.append(root_id)
    child = client.post("/api/v1/folders", json={"name": "Synthetic child", "parent_folder_id": root_id})
    assert child.status_code == 201, child.text
    child_id = child.json()["folder_id"]
    folders.append(child_id)
    assert root.json()["owner_user_id"] == owner
    assert client.patch(f"/api/v1/folders/{root_id}", json={"name": "Renamed", "metadata": {"synthetic": True}}).status_code == 200
    assert client.get("/api/v1/folders").json()["items"][0]["folder_id"] == root_id
    assert client.get("/api/v1/folders", params={"parent_folder_id": root_id}).json()["items"][0]["folder_id"] == child_id
    for _ in range(2):
        assert client.post(f"/api/v1/folders/{root_id}/documents/{identifier}").json() == {"deleted": True}
        assert client.post(f"/api/v1/library/favorites/{identifier}").json() == {"count": 1}
    listed = client.get(f"/api/v1/folders/{root_id}/documents").json()["items"]
    assert len(listed) == 1 and listed[0]["is_favorite"]
    assert client.get("/api/v1/library/favorites").json()["items"][0]["document_id"] == identifier
    assert client.get("/api/v1/library/recent").json()["items"][0]["document_id"] == identifier
    assert client.post("/api/v1/library/markers", json={"document_ids": [identifier, foreign]}).json() == [{"document_id": identifier, "is_favorite": True}]
    assert client.post(f"/api/v1/library/favorites/{foreign}").json() == {"count": 0}
    assert client.patch(f"/api/v1/library/documents/{identifier}/folder", json={"folder_id": child_id}).json() == {"success": True}
    assert client.delete(f"/api/v1/folders/{child_id}/documents/{identifier}").json() == {"deleted": True}
    assert client.patch(f"/api/v1/library/documents/{identifier}/folder", json={"folder_id": None}).status_code == 200
    assert client.delete(f"/api/v1/library/favorites/{identifier}").json() == {"count": 1}
    assert client.delete(f"/api/v1/folders/{root_id}").json() == {"deleted": True}
    with engine.connect() as connection:
        assert connection.scalar(text("SELECT count(*) FROM documents WHERE document_id=:id"), {"id": identifier}) == 1


@pytest.mark.parametrize("statement", [
    "SELECT storage_path FROM documents LIMIT 0",
    "SELECT processing_error FROM documents LIMIT 0",
    "SELECT embedding FROM document_embeddings LIMIT 0",
    "SELECT chunk_content FROM document_embeddings LIMIT 0",
    "SELECT * FROM auth_user LIMIT 0",
    "SELECT * FROM tenants LIMIT 0",
    "UPDATE documents SET filename='forbidden' WHERE false",
    "UPDATE documents SET document_id=document_id WHERE false",
    "DELETE FROM documents WHERE false",
    "UPDATE document_folders SET owner_user_id='43' WHERE false",
    "TRUNCATE document_favorites",
    "CREATE TABLE public.library_forbidden(id integer)",
    "SET ROLE document_library_reference_owner",
])
def test_real_login_rejects_unrelated_reads_and_writes(runtime, statement):
    engine = runtime[1]
    with engine.begin() as connection:
        with pytest.raises(DBAPIError) as failure:
            connection.execute(text(statement))
        assert failure.value.orig.sqlstate == "42501"


def test_reference_helper_uses_qualified_table_and_cannot_change_documents(runtime):
    _, engine, _, _, identifier, _, _ = runtime
    with engine.begin() as connection:
        connection.exec_driver_sql("CREATE TEMP TABLE documents(document_id text)")
        connection.exec_driver_sql("INSERT INTO documents VALUES ('synthetic-shadow-only')")
        assert connection.scalar(text("SELECT public.library_lock_document_reference(:id)"), {"id": identifier}) is True
        assert connection.scalar(text("SELECT public.library_lock_document_reference('synthetic-shadow-only')")) is False
        assert connection.scalar(text("SELECT public.library_lock_document_reference(NULL)")) is None
        assert connection.scalar(text("SELECT filename FROM public.documents WHERE document_id=:id"), {"id": identifier}) == "Synthetic runtime.txt"


def test_privilege_verifier_rejects_drift_without_persisting_it(runtime):
    admin = runtime[2]
    with admin.connect() as connection:
        transaction = connection.begin()
        connection.exec_driver_sql("GRANT UPDATE (document_id) ON public.documents TO document_library_runtime")
        with pytest.raises(psycopg.Error):
            execute_script(connection, SQL_ROOT / "library/verify_role.sql")
        transaction.rollback()
        execute_script(connection, SQL_ROOT / "library/verify_role.sql")


def test_readiness_requires_reference_function_permission(migrated_database, configured_client, monkeypatch):
    engine = create_engine(make_url(get_settings().database_url).set(database=migrated_database.url.database))

    def connection():
        with Session(engine) as session:
            yield session

    monkeypatch.setitem(app.dependency_overrides, get_session, connection)
    client, _ = configured_client
    try:
        assert client.get("/api/v1/health/db").status_code == 200
        with migrated_database.begin() as admin:
            admin.exec_driver_sql("REVOKE EXECUTE ON FUNCTION public.library_lock_document_reference(text) FROM document_library_runtime")
        response = client.get("/api/v1/health/db")
        assert response.status_code == 503 and response.json() == {"detail": "Document library dependencies are unavailable."}
        assert client.get("/api/v1/health").status_code == 200
    finally:
        engine.dispose()


def test_shared_metadata_patch_keeps_tenant(runtime, signing_key):
    client, _, _, owner, _, _, folders = runtime
    tenant = uuid4().hex
    claims = {"user_id": int(owner), "exp": 4102444800, "token_type": "access", "active_tenant_id": tenant}
    client.headers["Authorization"] = "Bearer " + jwt.encode(claims, signing_key, algorithm="RS256")
    result = client.post("/api/v1/folders", json={"name": "Shared", "visibility": "company"})
    assert result.status_code == 201
    folder = result.json()["folder_id"]
    folders.append(folder)
    patch = client.patch(f"/api/v1/folders/{folder}", json={"metadata": {"label": "review"}})
    assert patch.status_code == 200
    assert patch.json()["metadata"] == {"tenant_id": tenant, "label": "review"}


def test_runtime_versions_read(runtime):
    client, _, _, _, document, other, _ = runtime
    result = client.get(f"/api/v1/documents/{document}/versions")
    assert result.status_code == 200 and result.json() == []
    assert result.headers["cache-control"] == "private, no-store"
    assert client.get(f"/api/v1/documents/{other}/versions").status_code == 404


def test_runtime_version_retention(runtime, monkeypatch):
    client, _, _, _, document, other, _ = runtime
    monkeypatch.setenv("MAX_VERSIONS_PER_DOCUMENT", "2")
    url = f"/api/v1/documents/{document}/versions"
    body = {"storage_path": "synthetic/v.txt"}
    assert client.post(f"/api/v1/documents/{other}/versions", json=body).status_code == 404
    assert client.post(url, json={**body, "size_bytes": 2**63}).status_code == 422
    for number in range(1, 4):
        response = client.post(url, json=body)
        assert response.status_code == 201
        assert response.json()["version_number"] == number
    assert [v["version_number"] for v in client.get(url).json()] == [3, 2]


def test_runtime_version_diff(runtime):
    client, _, _, _, document, other, _ = runtime
    url = f"/api/v1/documents/{document}/versions"
    for number in (1, 2):
        assert client.post(url, json={"storage_path": f"synthetic/{number}"}).status_code == 201
    payload = {"from_version": 1, "to_version": 2, "from_text": "--old", "to_text": "++new"}
    result = client.post(url + "/compare", json=payload)
    assert result.status_code == 200
    diff = result.json()
    assert diff["added_lines"] == diff["removed_lines"] == 1 and not diff["identical"]
    assert client.post(f"/api/v1/documents/{other}/versions/compare", json=payload).status_code == 404
    assert client.post(url + "/compare", json={**payload, "to_version": 3}).status_code == 404
    assert client.post(url + "/compare", json={**payload, "to_version": 2**31}).status_code == 422


@pytest.fixture
def catalog(runtime, signing_key):
    client, _, admin, owner, document, other, _ = runtime
    tenant, second = uuid4().hex, uuid4().hex

    def choose(active):
        token = jwt.encode({
            "user_id": int(owner), "exp": 4102444800, "token_type": "access",
            "active_tenant_id": active,
            "tenant_memberships": [{"tenant_id": key, "role": "USER"} for key in (tenant, second)],
        }, signing_key, algorithm="RS256")
        client.headers["Authorization"] = f"Bearer {token}"

    with admin.begin() as conn:
        conn.execute(text("INSERT INTO tenants(tenant_id,name) VALUES (:id,:id)"),
                     [{"id": tenant}, {"id": second}])
        conn.execute(text("UPDATE documents SET tenant_id=:t WHERE document_id=:d"),
                     {"t": tenant, "d": document})
    try:
        choose(tenant)
        yield client, document, other, choose, tenant, second
    finally:
        with admin.begin() as conn:
            conn.execute(text("UPDATE documents SET tenant_id=NULL WHERE document_id=:d"), {"d": document})
            conn.execute(text("DELETE FROM tenants WHERE tenant_id IN (:a,:b)"), {"a": tenant, "b": second})


def test_runtime_tag_catalog(catalog):
    client, _, _, choose, tenant, second = catalog
    for name in ("Beta", "Alpha"):
        assert client.post("/api/v1/tags", json={"name": name}).status_code == 201
    tags = client.get("/api/v1/tags")
    assert tags.headers["cache-control"] == "private, no-store"
    assert [tag["name"] for tag in tags.json()] == ["Alpha", "Beta"]
    for active in (second, None):
        choose(active)
        assert client.get("/api/v1/tags").json() == []


def test_runtime_tag_create(catalog):
    client, _, _, choose, _, second = catalog
    name = {"name": "  Legal   Team  "}
    response = client.post("/api/v1/tags", json=name)
    assert response.status_code == 201 and response.json()["name"] == "Legal Team"
    assert client.post("/api/v1/tags", json={"name": "legal team"}).status_code == 409
    invalid = client.post("/api/v1/tags", json={**name, "color": "PRIVATE_SENTINEL"})
    assert invalid.status_code == 400 and "PRIVATE_SENTINEL" not in invalid.text
    choose(second)
    assert client.post("/api/v1/tags", json=name).status_code == 201
    choose(None)
    assert client.post("/api/v1/tags", json=name).status_code == 400


def test_runtime_tag_delete(catalog):
    client, _, _, choose, tenant, second = catalog
    tag = client.post("/api/v1/tags", json={"name": "Remove"}).json()["tag_id"]
    path = f"/api/v1/tags/{tag}"
    choose(second)
    assert client.delete(path).json() == {"deleted": False}
    choose(tenant)
    assert client.delete(path).json() == {"deleted": True}
    assert client.delete(path).json() == {"deleted": False}


def test_runtime_tag_document_list(catalog):
    client, document, other, choose, _, second = catalog
    path = f"/api/v1/documents/{document}/tags"
    assert client.get(path).json() == []
    assert client.get(f"/api/v1/documents/{other}/tags").status_code == 404
    choose(second)
    assert client.get(path).status_code == 404


def test_runtime_tag_document_attach(catalog):
    client, document, other, choose, tenant, second = catalog
    path = f"/api/v1/documents/{document}/tags"
    tag = client.post("/api/v1/tags", json={"name": "Project"}).json()["tag_id"]
    body = {"tag_id": tag}
    assert client.post(path, json=body).json() == {"success": True}
    assert client.post(path, json=body).json() == {"success": True}
    assert [item["tag_id"] for item in client.get(path).json()] == [tag]
    assert client.post(f"/api/v1/documents/{other}/tags", json=body).status_code == 404
    choose(second)
    other_tag = client.post("/api/v1/tags", json={"name": "Other"}).json()["tag_id"]
    assert client.post(path, json={"tag_id": other_tag}).status_code == 404
    choose(tenant)
    assert client.post(path, json={"tag_id": other_tag}).status_code == 404


def test_runtime_tag_document_detach(catalog):
    client, document, other, choose, tenant, second = catalog
    path = f"/api/v1/documents/{document}/tags"
    tag = client.post("/api/v1/tags", json={"name": "Project"}).json()["tag_id"]
    body = {"tag_id": tag}
    assert client.post(path, json=body).json() == {"success": True}
    choose(second)
    assert client.delete(f"{path}/{tag}").json() == {"deleted": False}
    choose(tenant)
    assert client.delete(f"{path}/{tag}").json() == {"deleted": True}
    assert client.delete(f"{path}/{tag}").json() == {"deleted": False}
    assert client.get(path).json() == []


def test_version_numbers_shared_by_concurrent_editors(runtime, catalog, monkeypatch):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier

    from app.infrastructure.database.repositories.library_repository_pg import LibraryRepositoryPg

    _, engine, _, owner, document, _, _ = runtime
    tenant = catalog[4]
    monkeypatch.setenv("MAX_VERSIONS_PER_DOCUMENT", "2")
    ready = Barrier(2, timeout=15)

    def create(editor):
        with Session(engine) as session:
            repo = LibraryRepositoryPg(session, {
                "user_id": editor,
                "tenant_memberships": [{"tenant_id": tenant, "role": "TENANT_ADMIN"}],
            })
            ready.wait()
            return repo.create_document_version(document, storage_path="synthetic/editor.txt").version_number

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(create, [int(owner), int(owner) + 1])) == [1, 2]
