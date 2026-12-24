import re
from os import environ
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url

from database_support import SQL_ROOT, execute_script, migrate

from identity_support import synthetic_identity  # noqa: F401
from app.config.settings import get_settings
from app.main import app


@pytest.fixture
def configured_client():
    with TestClient(app) as client:
        yield client, get_settings()


@pytest.fixture
def legacy_database():
    name = f"lib004_{uuid4().hex}"
    admin_url = make_url(environ["LIBRARY_TEST_DATABASE_URL"])
    admin = create_engine(admin_url, isolation_level="AUTOCOMMIT")
    engine, created = None, False
    try:
        with admin.connect() as connection:
            connection.exec_driver_sql(f'CREATE DATABASE "{name}"')
            created = True
        engine = create_engine(admin_url.set(database=name))
        with engine.connect() as connection:
            execute_script(connection, SQL_ROOT / "run_all.sql", legacy=True)
        yield engine
    finally:
        if engine is not None:
            engine.dispose()
        if created:
            assert re.fullmatch(r"lib004_[0-9a-f]{32}", name)
            with admin.connect() as connection:
                connection.exec_driver_sql(f'DROP DATABASE "{name}" WITH (FORCE)')
        admin.dispose()


@pytest.fixture
def migrated_database(legacy_database):
    migrate(legacy_database)
    with legacy_database.begin() as connection:
        execute_script(connection, SQL_ROOT / "library/permissions.sql")
        execute_script(connection, SQL_ROOT / "library/verify_role.sql")
    return legacy_database
