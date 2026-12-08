"""Tests for EVO-017: Google Drive incremental delta sync, versioning, idempotency, and ambiguous recovery."""

from __future__ import annotations

from app.application.drive_delta_sync import execute_drive_delta_sync


def test_drive_delta_sync_zero_reimports_when_unchanged_and_single_new_version_on_change() -> None:
    imports: list[dict] = []
    versions: list[dict] = []

    remote = [
        {"id": "g-1", "name": "contrato.pdf", "md5Checksum": "md5-v1", "modifiedTime": "2026-12-01T10:00:00Z"},
        {"id": "g-2", "name": "anexo.pdf", "md5Checksum": "md5-v2", "modifiedTime": "2026-12-02T10:00:00Z"},
    ]
    existing = {
        "g-1": {"document_id": "doc-1", "md5_checksum": "md5-v1", "modified_time": "2026-12-01T10:00:00Z", "version_number": 1},
        "g-2": {"document_id": "doc-2", "md5_checksum": "md5-v1", "modified_time": "2026-12-01T10:00:00Z", "version_number": 1},
    }

    seen_keys: set[str] = set()
    outcome = execute_drive_delta_sync(
        remote_files=remote,
        existing_by_file_id=existing,
        import_new_fn=lambda remote_file, idempotency_key: (imports.append(remote_file) or {"document_id": "doc-new"}),
        create_version_fn=lambda document_id, remote_file, idempotency_key: (
            versions.append({"document_id": document_id, "key": idempotency_key}) or {"version_number": 2}
        ),
        seen_idempotency_keys=seen_keys,
    )
    assert outcome.unchanged_ids == ["g-1"]
    assert len(outcome.imported) == 0
    assert len(outcome.versioned) == 1
    assert outcome.versioned[0]["document_id"] == "doc-2"
    assert outcome.versioned[0]["version_number"] == 2
    assert len(versions) == 1

    # Replaying with the same idempotency keys produces zero duplicate versions
    replay = execute_drive_delta_sync(
        remote_files=remote,
        existing_by_file_id=existing,
        import_new_fn=lambda remote_file, idempotency_key: {"document_id": "doc-new"},
        create_version_fn=lambda document_id, remote_file, idempotency_key: (
            versions.append({"document_id": document_id, "key": idempotency_key}) or {"version_number": 3}
        ),
        seen_idempotency_keys=seen_keys,
    )
    assert len(replay.versioned) == 0
    assert len(versions) == 1


def test_drive_delta_sync_preserves_ambiguous_response_for_review() -> None:
    def _timeout_upload(*, remote_file, idempotency_key):
        raise TimeoutError("upstream timeout during upload")

    outcome = execute_drive_delta_sync(
        remote_files=[{"id": "g-3", "name": "nuevo.pdf", "md5Checksum": "md5-abc"}],
        existing_by_file_id={},
        import_new_fn=_timeout_upload,
        create_version_fn=lambda **_kw: {"version_number": 2},
    )
    assert len(outcome.imported) == 0
    assert len(outcome.ambiguous) == 1
    assert outcome.ambiguous[0]["status"] == "AMBIGUOUS"
    assert outcome.ambiguous[0]["google_file_id"] == "g-3"
