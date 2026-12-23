"""Cross-service regression suite. Optional KI_TEST_DATABASE_URL uses temporary tables only."""
import importlib
import io
import json
import os
from pathlib import Path
import sys
import time
from types import SimpleNamespace
from unittest.mock import patch
from uuid import uuid4

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

ROOT = Path(__file__).resolve().parents[2] / "backend"
SERVICES = sorted(p.parents[2].name for p in ROOT.glob("*/app/config/kroniam_verifier.py")) + ["WorkspaceControl"]


@pytest.fixture(params=SERVICES)
def service(request, monkeypatch):
    # The services each ship an independent top-level app package.
    name = request.param
    saved = {k: v for k, v in sys.modules.items() if k == "app" or k.startswith("app.")}
    for key in saved:
        del sys.modules[key]
    monkeypatch.syspath_prepend(str(ROOT / name))
    monkeypatch.setenv("AUTH_PROVIDER", "kroniam")
    for k, v in {"ISSUER": "https://iam.example.test", "AUDIENCE": "docs",
                 "CLIENT_ID": "client", "CLIENT_SECRET": uuid4().hex}.items():
        monkeypatch.setenv("KRONIAM_" + k, v)
    try:
        yield name
    finally:
        for key in list(sys.modules):
            if key == "app" or key.startswith("app."):
                del sys.modules[key]
        sys.modules.update(saved)


def verify(name, claims):
    settings = SimpleNamespace(
        kroniam_issuer=os.getenv("KRONIAM_ISSUER", ""), kroniam_audience=os.getenv("KRONIAM_AUDIENCE", ""),
        kroniam_client_id="client", kroniam_client_secret=uuid4().hex,
        resolved_kroniam_introspect_url=lambda: "https://iam.example.test/oauth/introspect",
        auth_http_timeout_seconds=1, kroniam_http_timeout_seconds=1,
    )
    response = io.BytesIO(json.dumps(claims).encode())
    response.status = 200
    with patch("urllib.request.urlopen", return_value=response):
        token = uuid4().hex
        if name == "WorkspaceControl":
            return importlib.import_module("app.config.security")._introspect_kroniam_token(token, settings)
        verifier = importlib.import_module("app.config.kroniam_verifier")
        if hasattr(verifier, "verify_kroniam_bearer"):
            return verifier.verify_kroniam_bearer(token)
        return verifier.introspect_kroniam_token(token, settings)


def claims(org):
    return dict(active=True, iss="https://iam.example.test", aud=["docs"], sub="same",
                organization=org, exp=time.time()+600, roles=["superadmin", "SUPERADMIN"],
                permissions=["*"], is_superuser=True, is_superadmin=True)


def test_identity_boundary(service, monkeypatch):
    for org in ("A", "B"):
        data = claims(org)
        verified = verify(service, data)
        assert verified["organization"] == org
        assert not verified.get("is_superuser") and not verified.get("is_superadmin")
        assert "*" not in verified.get("permissions", [])
        for field in ("organization", "sub", "iss", "aud", "exp"):
            with pytest.raises(HTTPException) as error:
                verify(service, {k: v for k, v in data.items() if k != field})
            assert error.value.status_code == 401
    for key in ("KRONIAM_ISSUER", "KRONIAM_AUDIENCE"):
        with monkeypatch.context() as ctx:
            ctx.delenv(key)
            with pytest.raises(HTTPException) as error:
                verify(service, data)
            assert error.value.status_code == 503


@pytest.mark.skipif(not os.getenv("KI_TEST_DATABASE_URL"), reason="requires synthetic PostgreSQL")
@pytest.mark.parametrize("service", ["DocsAccess", "DocsSearch", "DocsLibrary", "DocsTransfer", "DocsExport"], indirect=True)
def test_two_companies(service):
    engine = create_engine(os.environ["KI_TEST_DATABASE_URL"])
    with Session(engine) as db:
        db.execute(text("CREATE TEMP TABLE documents(document_id text, tenant_id text, owner_user_id text, metadata jsonb)"))
        db.execute(text("CREATE TEMP TABLE document_assignments(document_id text, status text, assigned_to_user_id text, assigned_by_user_id text)"))
        db.execute(text("INSERT INTO documents VALUES ('a','A','same','{}'),('b','B','same','{}'),('c','B','other','{}')"))
        db.execute(text("CREATE TEMP TABLE document_exports(export_id text, owner_user_id text, metadata jsonb)"))
        db.execute(text("""INSERT INTO document_exports
            SELECT document_id, owner_user_id, jsonb_build_object('_kd_organization',tenant_id,
                '_kd_issuer','https://iam.example.test') FROM documents"""))
        for org in ("A", "B"):
            user = verify(service, claims(org))
            if service == "DocsExport":
                from app.config.security import ExportUser
                from app.infrastructure.database.repositories.export_repository_pg import ExportRepositoryPg
                from app.infrastructure.database.models import DocumentExportModel
                repo = ExportRepositoryPg(db, ExportUser(user["sub"], user["organization"], user["iss"]))
                result = repo._owned().with_entities(DocumentExportModel.export_id)
            else:
                from app.infrastructure.database.models import DocumentModel as doc
                query = db.query(doc.document_id)
                if service == "DocsAccess":
                    from app.infrastructure.database.repositories.document_access_repository_pg import DocumentAccessRepositoryPg
                    repo = DocumentAccessRepositoryPg(db, user)
                    result = repo._apply_access_filter(query)
                    delete = repo._apply_delete_access_filter(query, doc.owner_user_id, doc.tenant_id)
                    assert delete.all() == [(org.lower(),)]
                elif service == "DocsTransfer":
                    from app.infrastructure.database.repositories.transfer_repository_pg import TransferRepositoryPg
                    result = TransferRepositoryPg(db, user)._accessible_documents()
                elif service == "DocsSearch":
                    from app.infrastructure.database.repositories.document_search_repository_pg import DocumentSearchRepositoryPg
                    result = DocumentSearchRepositoryPg(db, user)._apply_access_filter(query)
                else:
                    from app.infrastructure.database.repositories.library_repository_pg import LibraryRepositoryPg
                    result = LibraryRepositoryPg(db, user)._apply_document_access_filter(query)
            assert result.all() == [(org.lower(),)]
        db.rollback()
    engine.dispose()

def test_workspace_authority(monkeypatch):
    with patch.dict(sys.modules):
        monkeypatch.syspath_prepend(str(ROOT / "WorkspaceControl"))
        security = importlib.import_module("app.config.security")
        local = {"principal_id": "local", "email": "", "display_name": "", "status": "ACTIVE",
                 "is_platform_admin": False}
        from unittest.mock import MagicMock
        session = MagicMock()
        session.execute.return_value.mappings.return_value.first.return_value = local
        session.execute.return_value.first.return_value = ("B",)
        monkeypatch.setattr(security, "_introspect_kroniam_token", lambda *_: claims("B"))
        members = [security.TenantMembershipContext("A", "TENANT_ADMIN")]
        monkeypatch.setattr(security, "_load_memberships", lambda *_: members)
        with pytest.raises(HTTPException) as error:
            security._verify_kroniam_token("token", None, session)
        assert error.value.status_code == 403
        members.append(security.TenantMembershipContext("B", "USER"))
        context = security._verify_kroniam_token("token", None, session)
        assert not context.is_platform_admin and context.active_role == "USER"
        assert [m.tenant_id for m in context.memberships] == ["B"]
        assert session.execute.call_args_list[-2].args[1] == {"issuer": claims("B")["iss"], "sub": "same"}
