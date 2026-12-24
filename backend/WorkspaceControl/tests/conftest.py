import os
import time
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text

from app.config import kroniam, security
from app.config.settings import Settings, get_settings
from app.infrastructure.database.connection import Database
from app.main import app

ISSUER, AUDIENCE = "http://kroniam.test", "http://krondocs.test"


class FakeKronIAM:
    """Stands in for the HTTP calls to KronIAM; everything after them is the real service."""

    def __init__(self):
        self.organization = str(uuid4())
        self.tokens, self.people, self.calls = {}, {}, []

    def sign_in(self, name, **claims):
        sub = self.people.setdefault(name, {"sub": str(uuid4()), "email": f"{name}@example.test", "name": f"{name} Demo"})["sub"]
        token = f"synthetic-{uuid4().hex}"
        self.tokens[token] = {
            "active": True, "iss": ISSUER, "aud": AUDIENCE, "sub": sub, "exp": int(time.time()) + 300,
            "organization": self.organization, **claims,
        }
        return {"Authorization": f"Bearer {token}"}

    def introspect(self, token, settings):
        self.calls.append(("introspect", token))
        return self.tokens.get(token, {"active": False})

    def userinfo(self, token, subject, settings):
        self.calls.append(("userinfo", token))
        return next(({"email": p["email"], "name": p["name"]} for p in self.people.values() if p["sub"] == subject), {})

    def organization_members(self, settings, organization):
        if organization != self.organization:
            return []
        return [{"external_sub": p["sub"], "email": p["email"], "display_name": p["name"], "status": "ACTIVE"}
                for p in self.people.values()]


@pytest.fixture
def settings():
    return Settings(kroniam_issuer=ISSUER, kroniam_audience=AUDIENCE, kroniam_client_id="synthetic",
                    kroniam_client_secret="synthetic", initial_admin_email="Owner@example.test")


@pytest.fixture
def identity(monkeypatch):
    fake = FakeKronIAM()
    for name in ("introspect", "userinfo", "organization_members"):
        monkeypatch.setattr(kroniam, name, getattr(fake, name))
    security._introspection_cache.clear()
    return fake


@pytest.fixture
def database():
    """Admin connection to a disposable schema; the service itself uses its minimum-privilege role."""
    url = os.environ.get("WORKSPACE_TEST_DATABASE_URL")
    if not url:
        pytest.skip("WORKSPACE_TEST_DATABASE_URL is required for PostgreSQL tests.")
    engine = create_engine(url)
    if not (engine.url.database or "").startswith("plat_"):
        raise RuntimeError("These tests empty the database: use a disposable plat_* one.")
    clean = "TRUNCATE public.tenants, public.workspace_principals, public.audit_logs CASCADE"
    with engine.begin() as connection:
        connection.execute(text(clean))
    yield engine
    with engine.begin() as connection:
        connection.execute(text(clean))
    engine.dispose()


@pytest.fixture
def client(database, identity, settings, monkeypatch):
    runtime = Database(os.environ["DATABASE_URL"])
    monkeypatch.setattr(app.state, "database", runtime, raising=False)
    app.dependency_overrides[get_settings] = lambda: settings
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()
        runtime.close()
