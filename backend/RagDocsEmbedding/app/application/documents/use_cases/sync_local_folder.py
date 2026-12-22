"""Read-only local folder SHA-256 incremental synchronizer with symlink & traversal protection (EVO-017)."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
import hashlib
import json
from pathlib import Path
from typing import Any

ALLOWED_SYNC_EXTENSIONS = frozenset({".pdf", ".docx", ".xlsx", ".pptx", ".txt", ".md", ".csv", ".png", ".jpg", ".jpeg", ".tiff"})
MAX_SYNC_FILE_BYTES = 20 * 1024 * 1024


@dataclass(frozen=True)
class SyncFileEntry:
    rel_path: str
    sha256: str
    size_bytes: int


@dataclass(frozen=True)
class SyncPlan:
    added: list[SyncFileEntry]
    modified: list[SyncFileEntry]
    unchanged: list[str]
    removed: list[str]
    skipped_unsafe: list[str]


def _sha256_path(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while chunk := handle.read(65536):
            digest.update(chunk)
    return digest.hexdigest()


def scan_local_folder_delta(
    root_dir: Path,
    existing_index: dict[str, str],
    *,
    confirm_deletes: bool = False,
) -> SyncPlan:
    """Scans a local directory read-only and computes added/modified/unchanged/removed files by SHA-256."""
    resolved_root = root_dir.resolve()
    if not resolved_root.is_dir():
        raise ValueError(f"Sync root is not a valid directory: {root_dir}")

    added: list[SyncFileEntry] = []
    modified: list[SyncFileEntry] = []
    unchanged: list[str] = []
    skipped_unsafe: list[str] = []
    seen_paths: set[str] = set()

    for path in sorted(resolved_root.rglob("*")):
        if path.is_symlink():
            skipped_unsafe.append(str(path.name))
            continue
        if not path.is_file():
            continue
        try:
            resolved_file = path.resolve(strict=True)
            rel = resolved_file.relative_to(resolved_root).as_posix()
        except ValueError:
            skipped_unsafe.append(str(path.name))
            continue

        if resolved_file.suffix.lower() not in ALLOWED_SYNC_EXTENSIONS:
            continue
        size = resolved_file.stat().st_size
        if size > MAX_SYNC_FILE_BYTES:
            skipped_unsafe.append(rel)
            continue

        seen_paths.add(rel)
        digest = _sha256_path(resolved_file)
        prev_sha = existing_index.get(rel)
        if prev_sha is None:
            added.append(SyncFileEntry(rel_path=rel, sha256=digest, size_bytes=size))
        elif prev_sha == digest:
            unchanged.append(rel)
        else:
            modified.append(SyncFileEntry(rel_path=rel, sha256=digest, size_bytes=size))

    removed = sorted(set(existing_index) - seen_paths) if confirm_deletes else []
    return SyncPlan(
        added=added,
        modified=modified,
        unchanged=unchanged,
        removed=removed,
        skipped_unsafe=skipped_unsafe,
    )


class LocalSyncIndexStore:
    """Persisted SHA-256 index mapping relative paths to document/version metadata (EVO-017)."""

    def __init__(self, index_path: Path) -> None:
        self._index_path = index_path

    def load(self) -> dict[str, dict[str, Any]]:
        if not self._index_path.is_file():
            return {}
        try:
            raw = json.loads(self._index_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return {}
        return raw if isinstance(raw, dict) else {}

    def save(self, entries: dict[str, dict[str, Any]]) -> None:
        self._index_path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self._index_path.with_suffix(f"{self._index_path.suffix}.tmp")
        tmp.write_text(json.dumps(entries, indent=2, sort_keys=True), encoding="utf-8")
        tmp.replace(self._index_path)

    def sha256_map(self) -> dict[str, str]:
        return {
            rel: str(meta.get("sha256") or "")
            for rel, meta in self.load().items()
            if isinstance(meta, dict) and meta.get("sha256")
        }


@dataclass(frozen=True)
class LocalSyncApplyResult:
    added_count: int
    modified_count: int
    unchanged_count: int
    removed_count: int
    skipped_unsafe: list[str]
    versions_created: list[dict[str, Any]]
    pending_deletes: list[str]


class LocalFolderSyncOrchestrator:
    """Coordinates preview and persisted incremental apply for local folder synchronization."""

    def __init__(self, index_store: LocalSyncIndexStore) -> None:
        self._store = index_store

    def preview(self, root_dir: Path, *, confirm_deletes: bool = False) -> dict[str, Any]:
        existing = self._store.sha256_map()
        plan = scan_local_folder_delta(root_dir, existing, confirm_deletes=True)
        return {
            "added": [entry.rel_path for entry in plan.added],
            "modified": [entry.rel_path for entry in plan.modified],
            "unchanged": list(plan.unchanged),
            "pending_deletes": list(plan.removed),
            "deletes_will_apply": bool(confirm_deletes),
            "skipped_unsafe": list(plan.skipped_unsafe),
        }

    def apply(
        self,
        root_dir: Path,
        *,
        on_added: Callable[[Path, SyncFileEntry], dict[str, Any]],
        on_modified: Callable[[Path, SyncFileEntry, dict[str, Any]], dict[str, Any]],
        on_removed: Callable[[str, dict[str, Any]], None] | None = None,
        confirm_deletes: bool = False,
    ) -> LocalSyncApplyResult:
        state = self._store.load()
        sha_map = {
            rel: str(meta.get("sha256") or "")
            for rel, meta in state.items()
            if isinstance(meta, dict) and meta.get("sha256")
        }
        plan_with_deletes = scan_local_folder_delta(root_dir, sha_map, confirm_deletes=True)
        resolved_root = root_dir.resolve()
        versions_created: list[dict[str, Any]] = []

        for entry in plan_with_deletes.added:
            result = on_added(resolved_root / entry.rel_path, entry)
            state[entry.rel_path] = {
                "sha256": entry.sha256,
                "size_bytes": entry.size_bytes,
                "document_id": result.get("document_id"),
                "version_number": int(result.get("version_number", 1)),
            }

        for entry in plan_with_deletes.modified:
            prev = state.get(entry.rel_path, {})
            result = on_modified(resolved_root / entry.rel_path, entry, prev)
            next_version = int(result.get("version_number", int(prev.get("version_number", 1)) + 1))
            state[entry.rel_path] = {
                "sha256": entry.sha256,
                "size_bytes": entry.size_bytes,
                "document_id": result.get("document_id") or prev.get("document_id"),
                "version_number": next_version,
            }
            versions_created.append(
                {
                    "rel_path": entry.rel_path,
                    "document_id": state[entry.rel_path]["document_id"],
                    "version_number": next_version,
                    "sha256": entry.sha256,
                }
            )

        removed_applied = 0
        pending_deletes = list(plan_with_deletes.removed)
        if confirm_deletes:
            for rel in pending_deletes:
                prev = state.pop(rel, {})
                if on_removed is not None:
                    on_removed(rel, prev)
                removed_applied += 1
            pending_deletes = []

        self._store.save(state)
        return LocalSyncApplyResult(
            added_count=len(plan_with_deletes.added),
            modified_count=len(plan_with_deletes.modified),
            unchanged_count=len(plan_with_deletes.unchanged),
            removed_count=removed_applied,
            skipped_unsafe=list(plan_with_deletes.skipped_unsafe),
            versions_created=versions_created,
            pending_deletes=pending_deletes,
        )
