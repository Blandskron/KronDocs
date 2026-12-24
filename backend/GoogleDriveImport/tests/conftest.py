import os
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

from identity_support import bearer, synthetic_identity  # noqa: F401
from app.config.settings import Settings
from app.main import create_app


@pytest.fixture
def settings():
    return Settings(database_url="postgresql+psycopg://synthetic@127.0.0.1:1/test")


@pytest.fixture(scope="session")
def engine():
    url = os.environ.get("DRIVE_TEST_DATABASE_URL")
    if not url:
        pytest.fail("An explicit synthetic DRIVE_TEST_DATABASE_URL is required")
    db = create_engine(url, hide_parameters=True, pool_pre_ping=True)
    yield db
    db.dispose()


@pytest.fixture
def identities(engine):
    marker = uuid4().hex
    ids = []
    tenant = None
    with engine.begin() as c:
        for suffix in ("owner", "other"):
            ids.append(f"synthetic-{suffix}-{marker}")
            c.execute(text("INSERT INTO workspace_principals(principal_id) VALUES(:id)"), {"id": ids[-1]})
        tenant = c.scalar(text("INSERT INTO tenants(name) VALUES(:name) RETURNING tenant_id"), {"name": marker})
        group = c.scalar(text("INSERT INTO tenant_groups(tenant_id,name) VALUES(:tenant,:name) RETURNING group_id"),
                         {"tenant": tenant, "name": marker})
        c.execute(text("INSERT INTO tenant_group_permissions(group_id,permission_code) VALUES(:g,'use_google_drive')"), {"g": group})
        for identifier in ids:
            c.execute(text("INSERT INTO tenant_memberships(tenant_id,user_id,role) VALUES(:t,:u,'USER')"), {"t": tenant, "u": identifier})
            c.execute(text("INSERT INTO tenant_user_groups(tenant_id,user_id,group_id) VALUES(:t,:u,:g)"),
                      {"t": tenant, "u": identifier, "g": group})
    result = {"owner": ids[0], "other": ids[1], "tenant": tenant, "group": group}
    try:
        yield result
    finally:
        with engine.begin() as c:
            c.execute(text("DELETE FROM google_drive_import_files WHERE import_id IN (SELECT import_id FROM google_drive_imports WHERE owner_user_id=ANY(:ids))"), {"ids": ids})
            c.execute(text("DELETE FROM google_drive_imports WHERE owner_user_id=ANY(:ids)"), {"ids": ids})
            c.execute(text("DELETE FROM google_drive_oauth_attempts WHERE owner_user_id=ANY(:ids)"), {"ids": ids})
            c.execute(text("DELETE FROM google_drive_connections WHERE owner_user_id=ANY(:ids)"), {"ids": ids})
            c.execute(text("DELETE FROM tenants WHERE tenant_id=:t"), {"t": tenant})
            c.execute(text("DELETE FROM workspace_principals WHERE principal_id=ANY(:ids)"), {"ids": ids})


@pytest.fixture
def token(identities):
    def make(user_id=identities["owner"], **claims):
        return bearer(user_id, **{"active_tenant_id": identities["tenant"], **claims})
    return make


@pytest.fixture
def runtime_url():
    url = make_url(os.environ["DRIVE_TEST_DATABASE_URL"])
    return url.set(username="drive_runtime", password=os.environ["DRIVE_TEST_RUNTIME_PASSWORD"]).render_as_string(hide_password=False)


@pytest.fixture
def client(runtime_url):
    settings = Settings(database_url=runtime_url)
    app = create_app(settings)
    with TestClient(app) as value:
        yield value
    assert app.state.database._engine is None
