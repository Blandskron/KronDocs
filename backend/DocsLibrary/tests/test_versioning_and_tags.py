"""Unit tests for EVO-014 document versioning diff, tag normalization, and shared folder visibility."""

from __future__ import annotations

import pytest

from app.domain.versioning_and_tags import (
    compute_version_diff,
    normalize_tag_name,
    validate_folder_visibility,
    validate_tag_color,
)


def test_deterministic_version_diff() -> None:
    v1 = "Clausula 1: Plazo de 30 dias.\nClausula 2: Multa 5%."
    v2 = "Clausula 1: Plazo de 45 dias.\nClausula 2: Multa 5%.\nClausula 3: Renovacion automatica."

    diff = compute_version_diff(v1, v2, from_label="v1", to_label="v2")
    assert diff.identical is False
    assert diff.added_lines == 2
    assert diff.removed_lines == 1
    assert "+Clausula 1: Plazo de 45 dias." in diff.unified_diff

    same = compute_version_diff(v1, v1)
    assert same.identical is True
    assert same.unified_diff == ""


def test_tag_and_folder_visibility_validation() -> None:
    assert normalize_tag_name("  Legal   Contratos ") == "Legal Contratos"
    assert validate_tag_color("emerald") == "emerald"
    assert validate_folder_visibility("area", "area-legal") == ("area", "area-legal")
    assert validate_folder_visibility("company", "area-ignored") == ("company", None)

    with pytest.raises(ValueError):
        normalize_tag_name("   ")
    with pytest.raises(ValueError):
        validate_tag_color("neon-invalid")
    with pytest.raises(ValueError):
        validate_folder_visibility("area", None)


def test_versioning_tags_and_shared_folder_http_routes() -> None:
    from types import SimpleNamespace
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from app.application.use_cases.manage_library import ManageLibrary
    from app.interfaces.api.v1.dependencies import get_library_use_case
    from app.interfaces.api.v1.routes.library_routes import router

    class FakeLibraryRepo:
        def __init__(self) -> None:
            self.versions: list[SimpleNamespace] = []
            self.tags: dict[str, SimpleNamespace] = {}
            self.doc_tags: dict[str, set[str]] = {}
            self.folders: list[SimpleNamespace] = []

        def create_folder(self, name, parent_folder_id, metadata, visibility="private", area_id=None):
            folder = SimpleNamespace(
                folder_id="fld-1",
                name=name,
                parent_folder_id=parent_folder_id,
                owner_user_id="u1",
                visibility=visibility,
                area_id=area_id,
                metadata_=metadata or {},
                document_count=0,
                created_at=None,
                updated_at=None,
            )
            self.folders.append(folder)
            return folder

        def create_document_version(self, document_id, *, storage_path, content_sha256=None, size_bytes=0, change_summary=""):
            v = SimpleNamespace(
                version_id=f"ver-{len(self.versions) + 1}",
                document_id=document_id,
                version_number=len(self.versions) + 1,
                storage_path=storage_path,
                content_sha256=content_sha256,
                size_bytes=size_bytes,
                change_summary=change_summary,
                created_by_user_id="u1",
                created_at=None,
            )
            self.versions.append(v)
            return v

        def list_document_versions(self, document_id):
            return [v for v in reversed(self.versions) if v.document_id == document_id]

        def compare_document_versions(self, document_id, *, from_version, to_version, from_text=None, to_text=None):
            diff = compute_version_diff(from_text or "a", to_text or "b", from_label=f"v{from_version}", to_label=f"v{to_version}")
            return {
                "document_id": document_id,
                "from_version": from_version,
                "to_version": to_version,
                "added_lines": diff.added_lines,
                "removed_lines": diff.removed_lines,
                "unified_diff": diff.unified_diff,
                "identical": diff.identical,
            }

        def create_tag(self, name, color="slate"):
            tag = SimpleNamespace(
                tag_id=f"tag-{len(self.tags) + 1}",
                tenant_id="t1",
                name=normalize_tag_name(name),
                color=validate_tag_color(color),
                created_by_user_id="u1",
                created_at=None,
            )
            self.tags[tag.tag_id] = tag
            return tag

        def list_tags(self):
            return list(self.tags.values())

        def attach_tag_to_document(self, document_id, tag_id):
            if tag_id not in self.tags:
                return False
            self.doc_tags.setdefault(document_id, set()).add(tag_id)
            return True

        def list_document_tags(self, document_id):
            return [self.tags[tid] for tid in self.doc_tags.get(document_id, set())]

        def detach_tag_from_document(self, document_id, tag_id):
            tags = self.doc_tags.get(document_id, set())
            if tag_id in tags:
                tags.remove(tag_id)
                return True
            return False

        def delete_tag(self, tag_id):
            return self.tags.pop(tag_id, None) is not None

    app = FastAPI()
    app.include_router(router, prefix="/api/v1")
    repo = FakeLibraryRepo()
    app.dependency_overrides[get_library_use_case] = lambda: ManageLibrary(repo)
    client = TestClient(app)

    f = client.post("/api/v1/folders", json={"name": "Legal", "visibility": "area", "area_id": "area-legal"})
    assert f.status_code == 201
    assert f.json()["visibility"] == "area"
    assert f.json()["area_id"] == "area-legal"

    v1 = client.post("/api/v1/documents/doc-1/versions", json={"storage_path": "docs/v1.pdf", "content_sha256": "aaaa1111bbbb", "size_bytes": 100})
    v2 = client.post("/api/v1/documents/doc-1/versions", json={"storage_path": "docs/v2.pdf", "content_sha256": "cccc2222dddd", "size_bytes": 120, "change_summary": "Updated clause"})
    assert v1.status_code == 201 and v1.json()["version_number"] == 1
    assert v2.status_code == 201 and v2.json()["version_number"] == 2
    assert len(client.get("/api/v1/documents/doc-1/versions").json()) == 2

    cmp = client.post("/api/v1/documents/doc-1/versions/compare", json={"from_version": 1, "to_version": 2, "from_text": "linea 1", "to_text": "linea 1\nlinea 2"})
    assert cmp.status_code == 200
    assert cmp.json()["added_lines"] == 1
    assert cmp.json()["identical"] is False

    t = client.post("/api/v1/tags", json={"name": "Contrato", "color": "blue"})
    assert t.status_code == 201
    tag_id = t.json()["tag_id"]
    assert client.post("/api/v1/documents/doc-1/tags", json={"tag_id": tag_id}).json() == {"success": True}
    assert len(client.get("/api/v1/documents/doc-1/tags").json()) == 1
    assert client.delete(f"/api/v1/documents/doc-1/tags/{tag_id}").json() == {"deleted": True}
    assert client.delete(f"/api/v1/tags/{tag_id}").json() == {"deleted": True}
