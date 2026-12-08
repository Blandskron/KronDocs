"""Tests for EVO-017: local folder SHA-256 delta sync and safe delete guard."""

from __future__ import annotations

from pathlib import Path

from app.application.documents.use_cases.sync_local_folder import scan_local_folder_delta


def test_local_folder_sync_detects_added_unchanged_modified_and_requires_delete_confirm(tmp_path: Path) -> None:
    doc_a = tmp_path / "a.md"
    doc_a.write_text("# Documento A v1", encoding="utf-8")

    # Initial scan -> 1 added
    plan1 = scan_local_folder_delta(tmp_path, {})
    assert [e.rel_path for e in plan1.added] == ["a.md"]
    assert plan1.modified == []
    assert plan1.unchanged == []

    index = {e.rel_path: e.sha256 for e in plan1.added}

    # Re-scan unchanged -> 0 reindexations
    plan2 = scan_local_folder_delta(tmp_path, index)
    assert plan2.added == []
    assert plan2.modified == []
    assert plan2.unchanged == ["a.md"]

    # Modify a.md -> detected as modified
    doc_a.write_text("# Documento A v2 modificado", encoding="utf-8")
    plan3 = scan_local_folder_delta(tmp_path, index)
    assert [e.rel_path for e in plan3.modified] == ["a.md"]

    # Delete a.md -> not removed unless confirm_deletes=True
    doc_a.unlink()
    plan4_safe = scan_local_folder_delta(tmp_path, index, confirm_deletes=False)
    assert plan4_safe.removed == []
    plan4_confirmed = scan_local_folder_delta(tmp_path, index, confirm_deletes=True)
    assert plan4_confirmed.removed == ["a.md"]


def test_orchestrator_persists_index_zero_reindex_and_single_version_on_modify(tmp_path: Path) -> None:
    from app.application.documents.use_cases.sync_local_folder import (
        LocalFolderSyncOrchestrator,
        LocalSyncIndexStore,
    )

    sync_dir = tmp_path / "workspace"
    sync_dir.mkdir()
    doc = sync_dir / "politica.md"
    doc.write_text("# Politica v1", encoding="utf-8")

    store = LocalSyncIndexStore(tmp_path / "state" / "index.json")
    orch = LocalFolderSyncOrchestrator(store)

    uploads: list[str] = []
    modifications: list[tuple[str, int]] = []
    deletions: list[str] = []

    preview1 = orch.preview(sync_dir)
    assert preview1["added"] == ["politica.md"]
    assert preview1["pending_deletes"] == []

    res1 = orch.apply(
        sync_dir,
        on_added=lambda _p, e: (uploads.append(e.rel_path) or {"document_id": "doc-1", "version_number": 1}),
        on_modified=lambda _p, e, prev: {"document_id": prev["document_id"], "version_number": prev["version_number"] + 1},
    )
    assert res1.added_count == 1
    assert res1.modified_count == 0
    assert uploads == ["politica.md"]

    # Rescan with no changes -> 0 reindexations
    res2 = orch.apply(
        sync_dir,
        on_added=lambda _p, e: (uploads.append(e.rel_path) or {"document_id": "doc-x", "version_number": 1}),
        on_modified=lambda _p, e, prev: (modifications.append((e.rel_path, 99)) or {"document_id": "doc-1", "version_number": 99}),
    )
    assert res2.added_count == 0
    assert res2.modified_count == 0
    assert res2.unchanged_count == 1
    assert len(uploads) == 1
    assert len(modifications) == 0

    # Modify -> exactly 1 new version (v2)
    doc.write_text("# Politica v2 actualizada", encoding="utf-8")
    res3 = orch.apply(
        sync_dir,
        on_added=lambda _p, e: {"document_id": "doc-x", "version_number": 1},
        on_modified=lambda _p, e, prev: (
            modifications.append((e.rel_path, prev["version_number"] + 1))
            or {"document_id": prev["document_id"], "version_number": prev["version_number"] + 1}
        ),
    )
    assert res3.modified_count == 1
    assert len(res3.versions_created) == 1
    assert res3.versions_created[0]["version_number"] == 2
    assert modifications == [("politica.md", 2)]

    # Delete file -> preview shows pending_deletes, apply without confirm keeps it, confirm removes it
    doc.unlink()
    res4_safe = orch.apply(
        sync_dir,
        on_added=lambda _p, e: {"document_id": "doc-x", "version_number": 1},
        on_modified=lambda _p, e, prev: {"document_id": "doc-1", "version_number": 2},
        on_removed=lambda rel, _prev: deletions.append(rel),
        confirm_deletes=False,
    )
    assert res4_safe.removed_count == 0
    assert res4_safe.pending_deletes == ["politica.md"]
    assert deletions == []

    res4_confirm = orch.apply(
        sync_dir,
        on_added=lambda _p, e: {"document_id": "doc-x", "version_number": 1},
        on_modified=lambda _p, e, prev: {"document_id": "doc-1", "version_number": 2},
        on_removed=lambda rel, _prev: deletions.append(rel),
        confirm_deletes=True,
    )
    assert res4_confirm.removed_count == 1
    assert deletions == ["politica.md"]
