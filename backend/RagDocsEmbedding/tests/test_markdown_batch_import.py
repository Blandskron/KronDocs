import io
import zipfile

from app.application.documents.use_cases.import_markdown_batch import ImportMarkdownBatch
from app.application.documents.use_cases.upload_document import UploadDocument
from app.domain.documents import Document, DocumentStatus
from app.infrastructure.storage.document_storage import LocalDocumentStorage


class _InMemoryWriter:
    def __init__(self):
        self.docs: list[Document] = []

    def create(self, filename, storage_path, mime_type, metadata=None, status="PENDING"):
        doc = Document(
            document_id=f"doc-{len(self.docs) + 1}",
            filename=filename,
            storage_path=storage_path,
            mime_type=mime_type,
            status=DocumentStatus(status),
            metadata=metadata or {},
            owner_user_id=(metadata or {}).get("owner_user_id"),
            tenant_id=(metadata or {}).get("tenant_id"),
        )
        self.docs.append(doc)
        return doc

    def find_existing_idempotent(self, owner_user_id, tenant_id, idempotency_key=None, content_sha256=None):
        for doc in self.docs:
            if doc.owner_user_id != owner_user_id or doc.tenant_id != tenant_id:
                continue
            if idempotency_key and doc.metadata.get("idempotency_key") == idempotency_key:
                return doc
            if content_sha256 and doc.metadata.get("content_sha256") == content_sha256:
                return doc
        return None


class _NoOpIngestion:
    def execute(self, _document_id):
        return None


def _build_zip(entries: list[tuple[str, bytes, bool]]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for name, data, is_symlink in entries:
            info = zipfile.ZipInfo(name)
            info.compress_type = zipfile.ZIP_DEFLATED
            if is_symlink:
                info.external_attr = (0o120777 << 16)
            zf.writestr(info, data)
    return buf.getvalue()


def test_zip_batch_import_rejects_malicious_and_deduplicates_on_reimport(tmp_path):
    writer = _InMemoryWriter()
    storage = LocalDocumentStorage(str(tmp_path))
    upload = UploadDocument(writer, storage, _NoOpIngestion())
    importer = ImportMarkdownBatch(upload)

    raw_zip = _build_zip([
        ("vault/nota_a.md", b"# Nota A\n\nContenido sintetico [[Nota-B]].", False),
        (".obsidian/workspace.json", b"{}", False),
        ("../../etc/passwd", b"malicious", False),
        ("vault/link.md", b"target", True),
        ("vault/bomb.md", b"0" * (1024 * 1024), False),
        ("vault/script.exe", b"MZ", False),
    ])
    meta = {"owner_user_id": "42", "tenant_id": "t1"}

    first = importer.execute_zip(raw_zip, base_metadata=meta, process=False)
    assert first.created == 1
    assert first.reused == 0
    assert first.rejected == 4
    reasons = {item.reason for item in first.items if item.status == "rejected"}
    assert reasons == {"PATH_TRAVERSAL", "SYMLINK_REJECTED", "ZIP_BOMB_RATIO", "UNSUPPORTED_EXTENSION"}

    # Re-importing the exact same archive reuses the existing document without creating duplicates.
    second = importer.execute_zip(raw_zip, base_metadata=meta, process=False)
    assert second.created == 0
    assert second.reused == 1
    assert len(writer.docs) == 1


class _FailingEmptyNotes:
    def __init__(self, storage, error=None):
        self.storage = storage
        self.error = error
        self.calls: list[str] = []

    def execute(self, document_id):
        self.calls.append(document_id)
        if self.error is not None:
            raise self.error


def test_batch_rejects_oversized_notes_instead_of_truncating(tmp_path, monkeypatch):
    from app.application.documents.use_cases import import_markdown_batch

    monkeypatch.setattr(import_markdown_batch, "MAX_BATCH_ENTRY_BYTES", 64)
    writer = _InMemoryWriter()
    importer = ImportMarkdownBatch(UploadDocument(writer, LocalDocumentStorage(str(tmp_path)), _NoOpIngestion()))
    meta = {"owner_user_id": "42", "tenant_id": "t1"}

    files = importer.execute_files(
        [("grande.md", b"# Nota\n" + b"a" * 64), ("chica.md", b"# Nota chica")], base_metadata=meta, process=False,
    )
    archive = importer.execute_zip(
        _build_zip([("vault/grande.md", bytes(range(65)), False)]), base_metadata=meta, process=False,
    )

    assert [(i.path_rel, i.status, i.reason) for i in files.items] == [
        ("grande.md", "rejected", "FILE_TOO_LARGE"), ("chica.md", "created", None),
    ]
    assert [(i.status, i.reason) for i in archive.items] == [("rejected", "FILE_TOO_LARGE")]
    assert [doc.filename for doc in writer.docs] == ["chica.md"]


def test_batch_reports_failed_items_and_keeps_importing(tmp_path):
    from app.shared.errors import ExtractionError, ExternalServiceError

    meta = {"owner_user_id": "42", "tenant_id": "t1"}
    for error, reason in ((ExtractionError("Document contains no extractable text."), "EXTRACTION_FAILED"),
                          (ExternalServiceError("model down"), "PROCESSING_FAILED")):
        writer = _InMemoryWriter()
        ingestion = _FailingEmptyNotes(tmp_path)
        importer = ImportMarkdownBatch(UploadDocument(writer, LocalDocumentStorage(str(tmp_path / reason)), ingestion))

        def fail_first(document_id, _calls=ingestion.calls, _error=error):
            _calls.append(document_id)
            if len(_calls) == 1:
                raise _error

        ingestion.execute = fail_first
        summary = importer.execute_files(
            [("vacia.md", b"   "), ("buena.md", b"# Nota sintetica")], base_metadata=meta, process=True,
        ).to_dict()

        assert (summary["created"], summary["failed"], summary["rejected"]) == (1, 1, 0)
        assert summary["items"][0] == {"path_rel": "vacia.md", "status": "failed", "document_id": "doc-1", "reason": reason}
        assert summary["items"][1]["status"] == "created"
        assert ingestion.calls == ["doc-1", "doc-2"]


def test_batch_stops_when_tenant_or_area_changed(tmp_path):
    import pytest

    from app.shared.errors import DocumentRelationConflict

    ingestion = _FailingEmptyNotes(tmp_path, DocumentRelationConflict("La empresa o el área cambió."))
    importer = ImportMarkdownBatch(UploadDocument(_InMemoryWriter(), LocalDocumentStorage(str(tmp_path)), ingestion))
    with pytest.raises(DocumentRelationConflict):
        importer.execute_files([("a.md", b"# A"), ("b.md", b"# B")], base_metadata={"owner_user_id": "42"}, process=True)
    assert len(ingestion.calls) == 1
