import os
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from identity_support import bearer, synthetic_identity  # noqa: F401
from app.config.database import get_session
from app.config.settings import Settings
from app.main import create_app


@pytest.fixture(autouse=True)
def require_explicit_postgres(request):
    if request.node.get_closest_marker("postgres") and not os.environ.get("EXPORT_TEST_DATABASE_URL"):
        pytest.fail("PostgreSQL tests require explicit EXPORT_TEST_DATABASE_URL and synthetic schema.")


@pytest.fixture
def owner():
    return "synthetic-" + uuid4().hex


@pytest.fixture
def settings(tmp_path):
    return Settings(database_url=os.environ.get("EXPORT_TEST_DATABASE_URL", "postgresql+psycopg://synthetic@127.0.0.1:1/test"),
                    export_storage_base_path=tmp_path / "exports",
                    db_pool_min_size=1, db_pool_max_size=2, db_timeout_seconds=1)


@pytest.fixture
def token_headers(owner):
    def make(user_id=owner, **claims):
        return bearer(user_id, **claims)
    return make


def insert_principal(session, identifier):
    session.execute(text("INSERT INTO workspace_principals (principal_id) VALUES (:id)"), {"id": identifier})


@pytest.fixture
def db_session(settings, owner):
    if not os.environ.get("EXPORT_TEST_DATABASE_URL"):
        pytest.fail("PostgreSQL tests require explicit EXPORT_TEST_DATABASE_URL and synthetic schema.")
    engine = create_engine(settings.database_url, hide_parameters=True)
    try:
        with engine.connect() as connection:
            transaction = connection.begin()
            session = Session(bind=connection, join_transaction_mode="create_savepoint")
            session.info["synthetic_ids"] = [owner]
            try:
                insert_principal(session, owner)
                yield session
            finally:
                session.close()
                transaction.rollback()
        with engine.connect() as connection:
            assert connection.scalar(text("SELECT count(*) FROM document_exports WHERE owner_user_id=:id"), {"id": owner}) == 0
            for identifier in session.info["synthetic_ids"]:
                assert connection.scalar(text("SELECT count(*) FROM workspace_principals WHERE principal_id=:id"), {"id": identifier}) == 0
                for table in ["document_exports", "conversations", "conversation_messages"]:
                    assert connection.scalar(text(f"SELECT count(*) FROM {table} WHERE owner_user_id=:id"), {"id": identifier}) == 0
    finally:
        engine.dispose()


@pytest.fixture
def other_id(db_session, owner):
    identifier = "synthetic-" + uuid4().hex
    insert_principal(db_session, identifier)
    db_session.info["synthetic_ids"].append(identifier)
    return identifier


@pytest.fixture
def committed_engine(settings, owner):
    engine = create_engine(settings.database_url, hide_parameters=True)
    try:
        with engine.begin() as connection:
            insert_principal(connection, owner)
        yield engine
    finally:
        try:
            with engine.begin() as connection:
                connection.execute(text("DELETE FROM document_exports WHERE owner_user_id=:id"), {"id": owner})
                connection.execute(text("DELETE FROM conversations WHERE owner_user_id=:id"), {"id": owner})
                connection.execute(text("DELETE FROM workspace_principals WHERE principal_id=:id"), {"id": owner})
            with engine.connect() as connection:
                for table, column, identifier in [("document_exports", "owner_user_id", owner),
                                                  ("conversations", "owner_user_id", owner), ("workspace_principals", "principal_id", owner)]:
                    assert connection.scalar(text(f"SELECT count(*) FROM {table} WHERE {column}=:id"), {"id": identifier}) == 0
        finally:
            engine.dispose()


@pytest.fixture
def client(settings, db_session):
    app = create_app(settings)
    app.dependency_overrides[get_session] = lambda: db_session
    with TestClient(app) as client:
        yield client
    assert app.state.database._engine is None
