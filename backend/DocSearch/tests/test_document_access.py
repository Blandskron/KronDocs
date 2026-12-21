from os import environ
from uuid import uuid4

import jwt
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import create_engine, event, text
from sqlalchemy.exc import ProgrammingError
from sqlalchemy.orm import Session

from app.application.documents.use_cases.build_chat_context import BuildChatContext
from app.application.documents.use_cases.get_document_chunks import GetDocumentChunks
from app.application.documents.use_cases.get_document_detail import GetDocumentDetail
from app.config.database import get_session
from app.config.security import require_authenticated_user
from app.config.settings import Settings, get_settings
from app.domain.documents import DocumentNotFoundError, InvalidDocumentSelectionError
from app.infrastructure.database.repositories.document_search_repository_pg import DocumentSearchRepositoryPg
from app.interfaces.api.v1.schemas.document_search_schema import ChatSelectionRequest
from app.main import app


@pytest.mark.parametrize("statement", [
    "SELECT storage_path FROM documents LIMIT 0",
    "SELECT processing_error FROM documents LIMIT 0",
    "SELECT embedding FROM document_embeddings LIMIT 0",
    "SELECT * FROM auth_user LIMIT 0",
    "UPDATE documents SET filename = filename WHERE false",
    "DELETE FROM document_embeddings WHERE false",
    "CREATE TABLE public.synthetic_search_probe (id integer)",
])
def test_runtime_connection_rejects_unauthorized_operations(statement):
    engine = create_engine(get_settings().database_url)
    try:
        with engine.connect() as connection:
            assert connection.scalar(text("SELECT current_user")) == "document_search_runtime"
            with pytest.raises(ProgrammingError) as error:
                connection.execute(text(statement))
            assert error.value.orig.sqlstate == "42501"
    finally:
        engine.dispose()


@pytest.fixture(scope="module")
def signing_key():
    return rsa.generate_private_key(public_exponent=65537, key_size=2048)


@pytest.mark.parametrize("claims", [
    {"exp": 4102444800},
    {"user_id": 42},
    {"user_id": True, "exp": 4102444800},
    {"user_id": "42", "exp": 4102444800},
    {"user_id": 0, "exp": 4102444800},
    {"user_id": 42, "exp": 0},
    {"user_id": 42, "exp": []},
    {"user_id": 42, "exp": 4102444800, "token_type": "refresh"},
])
def test_rejects_invalid_jwt(signing_key, tmp_path, claims):
    public_key = tmp_path / "public.pem"
    public_key.write_bytes(signing_key.public_key().public_bytes(
        serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo,
    ))
    token = jwt.encode({"token_type": "access", "sub": "42", "username": "42", **claims}, signing_key, algorithm="RS256")
    with pytest.raises(HTTPException) as error:
        require_authenticated_user(
            HTTPAuthorizationCredentials(scheme="Bearer", credentials=token),
            Settings(auth_jwt_public_key_path=str(public_key)),
        )
    assert error.value.status_code == 401
    assert error.value.headers == {"WWW-Authenticate": "Bearer"}


@pytest.fixture
def records():
    engine = create_engine(environ["SEARCH_TEST_DATABASE_URL"])
    marker = uuid4().hex
    tenant, foreign_tenant = uuid4().hex, uuid4().hex
    ids = {kind: uuid4().hex for kind in ("owned", "legacy", "group", "assigned", "managed", "foreign")}
    try:
        with Session(engine) as session:
            session.execute(text("INSERT INTO tenants (tenant_id, name) VALUES (:id, 'Synthetic')"), [
                {"id": tenant}, {"id": foreign_tenant},
            ])
            session.execute(text("""
                INSERT INTO documents (document_id, tenant_id, owner_user_id, filename, storage_path, mime_type, status, metadata)
                VALUES (:id, :tenant, :owner, :filename, 'fixture.txt', 'text/plain', 'PROCESSED', CAST(:metadata AS jsonb))
            """), [
                {"id": document, "tenant": foreign_tenant if kind == "foreign" else tenant,
                 "owner": "42" if kind == "owned" else None if kind == "legacy" else "43",
                 "filename": f"{marker}-{kind}.txt", "metadata": {
                     "owned": '{"owner_user_id":"43"}',
                     "legacy": '{"owner_user_id":"42"}',
                     "group": '{"owner_groups":["readers"]}',
                     "foreign": f'{{"owner_groups":["readers"],"tenant_id":"{tenant}"}}',
                 }.get(kind, "{}")}
                for kind, document in ids.items()
            ])
            session.execute(text("""
                INSERT INTO document_embeddings (document_id, chunk_index, chunk_content, embedding)
                VALUES (:id, 0, :content, array_fill(1.0::real, ARRAY[384])::vector)
            """), [{"id": document, "content": f"Synthetic fragment {marker}"} for document in ids.values()])
            session.execute(text("""
                INSERT INTO document_assignments (document_id, tenant_id, assigned_to_user_id, assigned_by_user_id)
                VALUES (:id, :tenant, :recipient, :sender)
            """), [
                {"id": ids["assigned"], "tenant": tenant, "recipient": "42", "sender": "43"},
                {"id": ids["managed"], "tenant": tenant, "recipient": "43", "sender": "42"},
            ])
            yield session, ids, tenant, marker
    finally:
        engine.dispose()


def test_permissions_apply_to_all_search_surfaces(records):
    session, ids, tenant, marker = records
    session.execute(text("SET LOCAL ROLE document_search_runtime"))
    actor = {"user_id": 42, "groups": ["readers"], "tenant_memberships": [{"tenant_id": tenant}]}
    repository = DocumentSearchRepositoryPg(session, actor)
    page = repository.search(query=marker)
    allowed = {ids[kind] for kind in ("owned", "legacy", "group", "assigned", "managed")}
    assert page.total == len(allowed)
    assert {item.document_id for item in page.items} == allowed
    assert all(item.chunk_count == 1 and marker in item.snippet for item in page.items)
    assert GetDocumentDetail(repository).execute(ids["legacy"]).document_id == ids["legacy"]
    assert GetDocumentChunks(repository).execute(ids["group"])[1] == 1
    selection = BuildChatContext(repository).execute([ids["assigned"], ids["owned"]])
    assert [item.document_id for item in selection.documents] == [ids["assigned"], ids["owned"]]

    for document_id in (ids["foreign"], "missing"):
        with pytest.raises(DocumentNotFoundError):
            GetDocumentDetail(repository).execute(document_id)
        with pytest.raises(DocumentNotFoundError):
            GetDocumentChunks(repository).execute(document_id)
        with pytest.raises(InvalidDocumentSelectionError):
            BuildChatContext(repository).execute([ids["owned"], document_id])

    assert DocumentSearchRepositoryPg(session, {"user_id": 43}).get_by_id(ids["owned"]) is None
    tenant_admin = DocumentSearchRepositoryPg(session, {
        "user_id": 44, "tenant_memberships": [{"tenant_id": tenant, "role": "TENANT_ADMIN"}],
    })
    assert tenant_admin.get_by_id(ids["group"]) is not None
    assert tenant_admin.get_by_id(ids["foreign"]) is None


def test_revocation_removes_assignment_access_for_sender_and_recipient(records):
    session, ids, _, marker = records
    repository = DocumentSearchRepositoryPg(session, {"user_id": 42})
    session.execute(text("UPDATE document_assignments SET status = 'CANCELLED' WHERE document_id = :id"), {"id": ids["assigned"]})
    session.execute(text("UPDATE document_assignments SET status = 'EXPIRED' WHERE document_id = :id"), {"id": ids["managed"]})
    session.execute(text("SET LOCAL ROLE document_search_runtime"))
    page = repository.search(query=marker)
    assert page.total == 2
    assert {item.document_id for item in page.items} == {ids["owned"], ids["legacy"]}
    for kind in ("assigned", "managed"):
        assert repository.get_by_id(ids[kind]) is None
        assert repository.get_chunks(ids[kind]) == ([], 0)
        assert repository.get_many_by_ids([ids[kind]]) == []


def test_search_paginates_ties_without_queries_per_document(records):
    session, ids, _, marker = records
    session.execute(text("SET LOCAL ROLE document_search_runtime"))
    repository = DocumentSearchRepositoryPg(session, {"user_id": 42})
    expected = sorted(ids[kind] for kind in ("owned", "legacy", "assigned", "managed"))
    queries = []
    connection = session.connection()

    def record_query(*_):
        queries.append(1)

    event.listen(connection, "before_cursor_execute", record_query)
    try:
        first = repository.search(query=marker, limit=3)
        assert len(queries) == 2
        second = repository.search(query=marker, limit=3, offset=3)
        empty = repository.search(query=marker, limit=3, offset=6)
        assert [item.document_id for item in first.items + second.items] == expected
        assert first.total == second.total == empty.total == len(expected)
        assert empty.items == []
        assert all(item.snippet == f"Synthetic fragment {marker}" for item in first.items + second.items)
        queries.clear()
        selection = repository.get_many_by_ids(expected[::-1])
        assert len(queries) == 1
        assert [item.document_id for item in selection] == expected[::-1]
        assert all(item.chunk_count == 1 and item.snippet is None for item in selection)
    finally:
        event.remove(connection, "before_cursor_execute", record_query)


@pytest.mark.parametrize("payload", [
    {"document_ids": []},
    {"document_ids": ["doc"] * 13},
    {"document_ids": [""]},
    {"document_ids": ["d" * 129]},
    {"document_ids": ["bad\x00id"]},
    {"document_ids": ["doc"], "session_id": "s" * 129},
])
def test_chat_selection_rejects_out_of_bounds_input(payload):
    with pytest.raises(ValidationError):
        ChatSelectionRequest.model_validate(payload)


def test_chat_selection_accepts_maximum_size():
    documents = [str(index).rjust(128, "d") for index in range(12)]
    selection = ChatSelectionRequest(document_ids=documents, session_id="s" * 128)
    assert selection.document_ids == documents


def test_http_document_contract(records, signing_key, tmp_path, monkeypatch):
    session, ids, _, marker = records
    owned = ids["owned"]
    private_value = "synthetic-internal-diagnostic"
    content = f"{marker} " + "x" * 400
    session.execute(text("UPDATE documents SET processing_error = :value WHERE document_id = :id"), {
        "id": owned, "value": private_value,
    })
    session.execute(text("""
        UPDATE document_embeddings
        SET chunk_content = :content, metadata = jsonb_build_object('internal', CAST(:value AS text))
        WHERE document_id = :id
    """), {"id": owned, "value": private_value, "content": f"\t{content}\n"})
    session.execute(text("SET LOCAL ROLE document_search_runtime"))
    public_key = tmp_path / "public.pem"
    public_key.write_bytes(signing_key.public_key().public_bytes(
        serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo,
    ))
    settings = get_settings().model_copy(update={"auth_jwt_public_key_path": str(public_key)})
    token = jwt.encode({"user_id": 42, "exp": 4102444800, "token_type": "access"}, signing_key, algorithm="RS256")
    monkeypatch.setitem(app.dependency_overrides, get_settings, lambda: settings)
    monkeypatch.setitem(app.dependency_overrides, get_session, lambda: session)
    base = "/api/v1/documents"

    with TestClient(app, headers={"Authorization": f"Bearer {token}"}) as client:
        for route in ("/api/v1/health", "/api/v1/health/db"):
            assert client.get(route).json() == {"status": "ok"}
        search = client.get(f"{base}/search", params={"q": marker})
        assert search.headers["cache-control"] == "no-store"
        assert client.get(f"{base}/search", params={"sort": "unknown"}).status_code == 422
        assert client.get(f"{base}/{owned}/chunks", params={"q": "%"}).json()["total"] == 0
        assert client.post(f"{base}/chat-selection", json={"document_ids": [" "]}).status_code == 422
        detail = client.get(f"{base}/{owned}")
        chunks = client.get(f"{base}/{owned}/chunks")
        selection = client.post(f"{base}/chat-selection", json={
            "document_ids": [ids["legacy"], owned, ids["legacy"]], "session_id": "synthetic-session",
        })
        for response in (search, detail, chunks, selection):
            assert response.status_code == 200
            assert '"metadata"' not in response.text
            assert '"processing_error"' not in response.text
            assert private_value not in response.text

        hit = next(item for item in search.json()["items"] if item["document_id"] == owned)
        assert hit["snippet"] == content[:360]
        assert detail.json()["snippet"] is None
        assert chunks.json()["items"][0]["content"] == f"\t{content}\n"
        assert selection.json()["session_id"] == "synthetic-session"
        assert [item["document_id"] for item in selection.json()["documents"]] == [ids["legacy"], owned]

        for suffix in ("", "/chunks"):
            denied = client.get(f"{base}/{ids['foreign']}{suffix}")
            assert denied.status_code == 404
            assert set(denied.json()) == {"detail"}
        for params in ({"q": "x" * 257}, {"q": "bad\x00text"}, {"offset": 10001}):
            assert client.get(f"{base}/search", params=params).status_code == 422
        for unavailable in (ids["foreign"], "missing"):
            denied = client.post(f"{base}/chat-selection", json={"document_ids": [owned, unavailable]})
            assert denied.status_code == 400
            assert denied.json() == {"detail": f"Documents not found: {unavailable}"}
        session.execute(text("RESET ROLE"))
        session.execute(text("UPDATE documents SET status = 'PENDING' WHERE document_id = :id"), {"id": owned})
        session.execute(text("SET LOCAL ROLE document_search_runtime"))
        pending = client.post(f"{base}/chat-selection", json={"document_ids": [owned]})
        assert pending.status_code == 400
        assert pending.json()["detail"].startswith("Only processed documents")
