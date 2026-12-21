"""Incremental delta detector for Google Drive imports using modified_time and md5Checksum (EVO-017)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class DeltaPlan:
    new_files: list
    unchanged_ids: list[str]
    review: list[dict[str, str]]


def plan_delta(files, existing, versions, current_version):
    """Client metadata may veto an upload, never authorize a replacement."""
    plan = DeltaPlan([], [], [])
    for item in files:
        key = item.file_id
        if key not in versions and key not in existing:
            plan.new_files.append(item)
        elif versions.get(key) and versions[key] == current_version(key):
            plan.unchanged_ids.append(key)
        else:
            plan.review.append({"google_file_id": key, "status": "REVIEW_REQUIRED"})
    return plan


@dataclass(frozen=True)
class DriveDeltaResult:
    to_import: list[dict[str, Any]]
    unchanged_ids: list[str]


def detect_drive_deltas(
    remote_files: list[dict[str, Any]],
    existing_by_file_id: dict[str, dict[str, Any]],
) -> DriveDeltaResult:
    """Returns only new or changed Drive files based on md5Checksum / modifiedTime."""
    to_import: list[dict[str, Any]] = []
    unchanged_ids: list[str] = []

    for item in remote_files:
        file_id = str(item.get("id") or item.get("file_id") or "").strip()
        if not file_id:
            continue
        prev = existing_by_file_id.get(file_id)
        if prev is None:
            to_import.append(item)
            continue

        remote_md5 = str(item.get("md5Checksum") or item.get("md5_checksum") or "").strip()
        prev_md5 = str(prev.get("md5_checksum") or "").strip()
        remote_mtime = str(item.get("modifiedTime") or item.get("modified_time") or "").strip()
        prev_mtime = str(prev.get("modified_time") or "").strip()

        if (remote_md5 and prev_md5 and remote_md5 == prev_md5) or (
            not remote_md5 and remote_mtime and prev_mtime and remote_mtime == prev_mtime
        ):
            unchanged_ids.append(file_id)
        else:
            to_import.append(item)

    return DriveDeltaResult(to_import=to_import, unchanged_ids=unchanged_ids)


@dataclass(frozen=True)
class DriveDeltaSyncOutcome:
    imported: list[dict[str, Any]]
    versioned: list[dict[str, Any]]
    unchanged_ids: list[str]
    ambiguous: list[dict[str, Any]]


def execute_drive_delta_sync(
    *,
    remote_files: list[dict[str, Any]],
    existing_by_file_id: dict[str, dict[str, Any]],
    import_new_fn,
    create_version_fn,
    seen_idempotency_keys: set[str] | None = None,
) -> DriveDeltaSyncOutcome:
    """Runs incremental Drive delta detection with idempotency, versioning, and ambiguous-result preservation."""
    delta = detect_drive_deltas(remote_files, existing_by_file_id)
    imported: list[dict[str, Any]] = []
    versioned: list[dict[str, Any]] = []
    ambiguous: list[dict[str, Any]] = []
    dedup = seen_idempotency_keys if seen_idempotency_keys is not None else set()

    for item in delta.to_import:
        file_id = str(item.get("id") or item.get("file_id") or "").strip()
        revision_token = str(
            item.get("md5Checksum") or item.get("md5_checksum") or item.get("modifiedTime") or item.get("modified_time") or "rev"
        ).strip()
        idem_key = f"drive:{file_id}:{revision_token}"
        if idem_key in dedup:
            continue

        prev = existing_by_file_id.get(file_id)
        try:
            if prev and prev.get("document_id"):
                ver = create_version_fn(
                    document_id=str(prev["document_id"]),
                    remote_file=item,
                    idempotency_key=idem_key,
                )
                dedup.add(idem_key)
                versioned.append(
                    {
                        "google_file_id": file_id,
                        "document_id": str(prev["document_id"]),
                        "version_number": int(ver.get("version_number", int(prev.get("version_number", 1)) + 1)),
                        "idempotency_key": idem_key,
                    }
                )
            else:
                created = import_new_fn(remote_file=item, idempotency_key=idem_key)
                dedup.add(idem_key)
                imported.append(
                    {
                        "google_file_id": file_id,
                        "document_id": str(created.get("document_id") or ""),
                        "version_number": 1,
                        "idempotency_key": idem_key,
                    }
                )
        except TimeoutError:
            dedup.add(idem_key)
            ambiguous.append(
                {
                    "google_file_id": file_id,
                    "status": "AMBIGUOUS",
                    "idempotency_key": idem_key,
                    "error": "Ambiguous upstream response; requires manual review.",
                }
            )

    return DriveDeltaSyncOutcome(
        imported=imported,
        versioned=versioned,
        unchanged_ids=list(delta.unchanged_ids),
        ambiguous=ambiguous,
    )
