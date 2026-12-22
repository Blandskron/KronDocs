"""Local folder sync stays off by default and never reaches the originals store."""

from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.config.security import require_authenticated_user
from app.config.settings import Settings, get_settings
from app.interfaces.api.v1.dependencies import get_upload_document
from app.interfaces.api.v1.routes.document_routes import router

ADMIN = {"user_id": 42, "active_tenant_id": "t1", "tenant_memberships": [{"tenant_id": "t1", "role": "TENANT_ADMIN"}]}
UPLOADER = {"user_id": 43, "active_tenant_id": "t1", "active_permissions": ["upload_documents"]}


class _Uploads:
    def __init__(self):
        self.names: list[str] = []

    def execute(self, filename, **_kwargs):
        self.names.append(filename)
        return SimpleNamespace(document_id=f"doc-{len(self.names)}")


def _client(tmp_path: Path, *, user=ADMIN, base: str | None = "sync", state: str = ""):
    storage = tmp_path / "documents"
    storage.mkdir(exist_ok=True)
    (storage / "foreign-tenant.txt").write_text("contrato sintetico de otra empresa", encoding="utf-8")
    sync = tmp_path / "sync"
    (sync / "equipo").mkdir(parents=True, exist_ok=True)
    (sync / "equipo" / "nota.md").write_text("# Nota sintetica", encoding="utf-8")
    settings = Settings(
        database_url="fixture",
        document_storage_base_path=str(storage),
        local_sync_base_path="" if base is None else str(tmp_path / base),
        local_sync_state_dir=state,
    )
    uploads = _Uploads()
    app = FastAPI()
    app.include_router(router, prefix="/api/v1/documents")
    app.dependency_overrides[require_authenticated_user] = lambda: user
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_upload_document] = lambda: uploads
    return TestClient(app), uploads


@pytest.mark.parametrize("action", ["preview", "apply"])
def test_sync_is_disabled_without_dedicated_base(tmp_path, action):
    client, uploads = _client(tmp_path, base=None)
    response = client.post(f"/api/v1/documents/sync-local/{action}", json={"root_dir": str(tmp_path / "documents")})
    assert response.status_code == 404
    assert uploads.names == []


@pytest.mark.parametrize("user", [UPLOADER, {"user_id": 44, "active_tenant_id": "t2",
                                              "tenant_memberships": [{"tenant_id": "t1", "role": "TENANT_ADMIN"}]}])
def test_sync_requires_admin_of_active_tenant(tmp_path, user):
    client, uploads = _client(tmp_path, user=user)
    response = client.post("/api/v1/documents/sync-local/apply", json={"root_dir": "equipo"})
    assert response.status_code == 403
    assert uploads.names == []


@pytest.mark.parametrize("root_dir", ["..", "../documents", "/", "equipo/../../documents"])
def test_sync_rejects_paths_outside_base(tmp_path, root_dir):
    client, uploads = _client(tmp_path)
    response = client.post("/api/v1/documents/sync-local/apply", json={"root_dir": root_dir})
    assert response.status_code == 403
    assert uploads.names == []


@pytest.mark.parametrize(("base", "state"), [("documents", ""), (".", ""), ("sync", "sync/state")])
def test_sync_refuses_base_overlapping_storage_or_state(tmp_path, caplog, base, state):
    client, uploads = _client(tmp_path, base=base, state=str(tmp_path / state) if state else "")
    response = client.post("/api/v1/documents/sync-local/apply", json={"root_dir": "."})
    assert response.status_code == 503
    assert uploads.names == []
    assert "overlaps document storage" in caplog.text


def test_sync_rejects_invalid_path_and_files(tmp_path):
    client, _ = _client(tmp_path)
    assert client.post("/api/v1/documents/sync-local/preview", json={"root_dir": "equipo\x00"}).status_code == 400
    assert client.post("/api/v1/documents/sync-local/preview", json={"root_dir": "equipo/nota.md"}).status_code == 400


def test_sync_ingests_relative_folder_and_keeps_state_outside_it(tmp_path):
    client, uploads = _client(tmp_path)
    preview = client.post("/api/v1/documents/sync-local/preview", json={"root_dir": "equipo"})
    assert preview.status_code == 200
    assert preview.json()["added"] == ["nota.md"]
    applied = client.post("/api/v1/documents/sync-local/apply", json={"root_dir": "equipo", "process": False})
    assert applied.status_code == 200
    assert applied.json()["added_count"] == 1
    assert uploads.names == ["nota.md"]
    assert (tmp_path / "documents" / ".sync_state" / "t1_42.json").is_file()
    assert not list((tmp_path / "sync").rglob("*.json"))
