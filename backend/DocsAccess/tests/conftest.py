from os import environ
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, delete, text

from identity_support import bearer, synthetic_identity  # noqa: F401
from app.config.settings import get_settings
from app.infrastructure.database.models import AuditLogModel, DocumentModel, NotificationModel, TenantModel
from app.main import app


@pytest.fixture
def workflow(monkeypatch):
    engine = create_engine(environ["ACCESS_TEST_DATABASE_URL"])
    runtime_engine = create_engine(get_settings().database_url)
    tenant, foreign_tenant = uuid4().hex, uuid4().hex
    users, documents = {}, {name: uuid4().hex for name in ("owned", "private", "foreign")}
    try:
        with engine.begin() as connection:
            connection.execute(text("INSERT INTO tenants (tenant_id, name) VALUES (:id, 'Synthetic workflow')"), [
                {"id": tenant}, {"id": foreign_tenant},
            ])
            for name in ("manager", "leader", "recipient", "other", "outsider", "super"):
                users[name] = uuid4().hex
                connection.execute(text("""
                    INSERT INTO workspace_principals (principal_id, is_platform_admin) VALUES (:id, :admin)
                """), {"id": users[name], "admin": name == "super"})
                if name != "super":
                    connection.execute(text("""
                        INSERT INTO tenant_memberships (tenant_id, user_id, role, status)
                        VALUES (:tenant, :user, :role, 'ACTIVE')
                    """), {
                        "tenant": foreign_tenant if name == "outsider" else tenant,
                        "user": users[name],
                        "role": {"manager": "TENANT_ADMIN", "outsider": "TENANT_ADMIN", "leader": "LEADER"}.get(name, "USER"),
                    })
            for name, document_id in documents.items():
                connection.execute(text("""
                    INSERT INTO documents (document_id, tenant_id, owner_user_id, filename, storage_path, mime_type)
                    VALUES (:id, :tenant, :owner, 'synthetic.txt', 'synthetic-workflow.txt', 'text/plain')
                """), {
                    "id": document_id, "tenant": foreign_tenant if name == "foreign" else tenant,
                    "owner": users[{"owned": "leader", "private": "manager", "foreign": "outsider"}[name]],
                })

        async def paused_cleanup(database, path_resolver, stop):
            await stop.wait()

        monkeypatch.setattr("app.main.deletion_cleanup_loop", paused_cleanup)
        with TestClient(app, raise_server_exceptions=False) as client:
            def request(method, path, actor="manager", payload=None, **claims):
                claims.setdefault("active_tenant_id", foreign_tenant if actor == "outsider" else tenant)
                headers = bearer(users[actor], **claims)
                return client.request(method, f"/api/v1/documents/{path}", json=payload, headers=headers)

            def post(path, actor="manager", payload=None, **claims):
                return request("POST", path, actor, payload, **claims)

            def get(path, actor="manager"):
                return request("GET", path, actor)

            def assign(actor="manager", recipient="recipient", document="owned", **fields):
                return post(f"{documents[document]}/assignments", actor, {
                    "assigned_to_user_id": users.get(recipient, recipient), **fields,
                })

            yield SimpleNamespace(
                engine=engine, runtime_engine=runtime_engine, client=client, users=users, documents=documents, tenant=tenant, foreign_tenant=foreign_tenant,
                post=post, get=get, assign=assign,
            )
    finally:
        with engine.begin() as connection:
            connection.execute(delete(DocumentModel).where(DocumentModel.document_id.in_(documents.values())))
            connection.execute(delete(NotificationModel).where(NotificationModel.recipient_user_id.in_(users.values())))
            connection.execute(delete(AuditLogModel).where(AuditLogModel.actor_user_id.in_(users.values())))
            connection.execute(delete(TenantModel).where(TenantModel.tenant_id.in_([tenant, foreign_tenant])))
            connection.execute(text("DELETE FROM workspace_principals WHERE principal_id = ANY(:ids)"), {"ids": list(users.values())})
        engine.dispose()
        runtime_engine.dispose()

