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


@pytest.fixture
def settings():
    return Settings(
        database_url=os.environ["PROFILE_TEST_DATABASE_URL"],
        db_pool_min_size=1, db_pool_max_size=2, db_timeout_seconds=1,
    )


@pytest.fixture
def profile_id():
    return "synthetic-" + uuid4().hex


@pytest.fixture
def token_headers(profile_id):
    def make(user_id=profile_id, **claims):
        return bearer(user_id, **claims)
    return make


def insert_principal(session, identifier):
    session.execute(text("INSERT INTO workspace_principals (principal_id) VALUES (:id)"), {"id": identifier})


@pytest.fixture
def db_session(settings, profile_id):
    # Explicit opt-in URL, existing schema only. Even route-level commit stays in the savepoint.
    engine = create_engine(settings.database_url, hide_parameters=True)
    with engine.connect() as connection:
        transaction = connection.begin()
        session = Session(bind=connection, join_transaction_mode="create_savepoint")
        identifiers = [profile_id]
        session.info["synthetic_ids"] = identifiers
        try:
            insert_principal(session, profile_id)
            yield session
        finally:
            session.close()
            transaction.rollback()
    try:
        with engine.connect() as connection:
            for identifier in identifiers:
                assert connection.scalar(text("SELECT count(*) FROM user_profiles WHERE user_id=:id"),
                                         {"id": identifier}) == 0
                assert connection.scalar(text("SELECT count(*) FROM workspace_principals WHERE principal_id=:id"),
                                         {"id": identifier}) == 0
    finally:
        engine.dispose()


@pytest.fixture
def other_id(db_session):
    identifier = "synthetic-" + uuid4().hex
    insert_principal(db_session, identifier)
    db_session.info["synthetic_ids"].append(identifier)
    return identifier


@pytest.fixture
def client(settings, db_session):
    app = create_app(settings)
    app.dependency_overrides[get_session] = lambda: db_session
    with TestClient(app) as configured:
        yield configured
    assert app.state.database._engine is None

@pytest.fixture
def committed_engine(settings, profile_id):
    engine = create_engine(settings.database_url, hide_parameters=True)
    created = False
    try:
        with Session(engine) as session:
            insert_principal(session, profile_id)
            session.commit()
            created = True
        yield engine
    finally:
        try:
            if created:
                with engine.begin() as connection:
                    connection.execute(text("DELETE FROM user_profiles WHERE user_id=:id"), {"id": profile_id})
                    connection.execute(text("DELETE FROM workspace_principals WHERE principal_id=:id"), {"id": profile_id})
                with engine.connect() as connection:
                    assert connection.scalar(text("SELECT count(*) FROM user_profiles WHERE user_id=:id"), {"id": profile_id}) == 0
                    assert connection.scalar(text("SELECT count(*) FROM workspace_principals WHERE principal_id=:id"), {"id": profile_id}) == 0
        finally:
            engine.dispose()
