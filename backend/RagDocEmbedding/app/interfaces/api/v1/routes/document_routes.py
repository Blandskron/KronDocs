import logging
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, UploadFile, status
from pydantic import BaseModel, Field

from app.application.documents.ports.document_reader import DocumentReader
from app.application.documents.use_cases.import_markdown_batch import ImportMarkdownBatch
from app.application.documents.use_cases.ingest_existing_document import IngestExistingDocument
from app.application.documents.use_cases.sync_local_folder import LocalFolderSyncOrchestrator, LocalSyncIndexStore
from app.application.documents.use_cases.upload_document import UploadDocument
from app.config.security import (
    active_tenant_id,
    build_document_access_metadata,
    can_access_document,
    can_manage_document,
    require_authenticated_user,
    require_local_sync_user,
    require_upload_user,
    user_id,
)
from app.config.settings import Settings, get_settings
from app.domain.documents.exceptions import DocumentNotFoundError
from app.shared.constants import MAX_BATCH_ARCHIVE_BYTES, MAX_BATCH_ENTRY_BYTES
from app.shared.errors import PayloadTooLarge
from app.interfaces.api.v1.dependencies import get_document_reader, get_ingest_existing_document, get_upload_document
from app.interfaces.api.v1.form_utils import detect_mime_type, parse_metadata, resolve_mime_type
from app.interfaces.api.v1.schemas.document_schema import (
    BatchImportResponse,
    DocumentProcessResponse,
    DocumentStatusResponse,
    DocumentUploadResponse,
)

router = APIRouter()
logger = logging.getLogger("app.documents")


@router.post(
    "/upload", response_model=DocumentUploadResponse,
    responses={
        409: {"description": "La empresa o el área cambió. Recargar sesión antes de reintentar."},
        413: {"description": "El archivo supera 20 MiB o los metadatos 64 KiB."},
        415: {"description": "Tipo de documento no admitido; no se almacena nada."},
        422: {"description": "Sin texto extraíble o límites de extracción; el documento queda FAILED."},
    },
)
def upload_document(
    file: UploadFile = File(...),
    metadata: str | None = Form(default=None),
    process: bool = Form(default=True),
    current_user: dict = Depends(require_upload_user),
    use_case: UploadDocument = Depends(get_upload_document),
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
) -> DocumentUploadResponse:
    document_metadata = {
        **parse_metadata(metadata),
        **build_document_access_metadata(current_user),
    }
    mime_type = detect_mime_type(file)
    clean_key = idempotency_key if isinstance(idempotency_key, str) else None
    document = use_case.execute(
        filename=file.filename or "document",
        mime_type=mime_type,
        file=file.file,
        metadata=document_metadata,
        process=process,
        idempotency_key=clean_key,
    )
    return DocumentUploadResponse(
        document_id=document.document_id,
        filename=document.filename,
        status=document.status.value,
        mime_type=document.mime_type,
        storage_path=document.storage_path,
        metadata=document.metadata or {},
    )


@router.post(
    "/import-batch", response_model=BatchImportResponse,
    responses={
        409: {"description": "La empresa o el área cambió. Recargar sesión antes de reintentar."},
        413: {"description": "El lote supera 25 MiB."},
    },
)
def import_markdown_batch(
    files: list[UploadFile] = File(...),
    process: bool = Form(default=True),
    current_user: dict = Depends(require_upload_user),
    use_case: UploadDocument = Depends(get_upload_document),
) -> dict:
    batch_use_case = ImportMarkdownBatch(use_case)
    base_metadata = build_document_access_metadata(current_user)
    if len(files) == 1 and (files[0].filename or "").lower().endswith(".zip"):
        raw = files[0].file.read(MAX_BATCH_ARCHIVE_BYTES + 1)
        if len(raw) > MAX_BATCH_ARCHIVE_BYTES:
            raise PayloadTooLarge("Batch archive exceeds 25 MiB.")
        return batch_use_case.execute_zip(raw, base_metadata=base_metadata, process=process).to_dict()
    # Read one byte past the limit so oversized notes are rejected instead of truncated.
    entries = [(item.filename or "note.md", item.file.read(MAX_BATCH_ENTRY_BYTES + 1)) for item in files]
    return batch_use_case.execute_files(entries, base_metadata=base_metadata, process=process).to_dict()


class LocalSyncRequest(BaseModel):
    root_dir: str = Field(..., min_length=1, max_length=1024)
    confirm_deletes: bool = False
    process: bool = True


def _overlaps(first: Path, second: Path) -> bool:
    return first.is_relative_to(second) or second.is_relative_to(first)


def _resolve_sync_root_and_store(
    root_dir: str, current_user: dict, settings: Settings,
) -> tuple[Path, LocalSyncIndexStore]:
    # Disabled unless the operator names a dedicated folder: without it any readable
    # container path, including every tenant's originals, could be ingested.
    configured_base = settings.local_sync_base_path.strip()
    if not configured_base:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Local folder sync is not enabled.")
    base_path = Path(configured_base).resolve()
    storage_path = Path(settings.document_storage_base_path).resolve()
    state_dir = Path(settings.local_sync_state_dir.strip() or storage_path / ".sync_state").resolve()
    if _overlaps(base_path, storage_path) or _overlaps(base_path, state_dir):
        logger.error("Local folder sync refused: LOCAL_SYNC_BASE_PATH overlaps document storage or sync state.")
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Local folder sync is misconfigured.")
    try:
        candidate = (base_path / root_dir).resolve()
    except (OSError, RuntimeError, ValueError) as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid local folder path.") from exc
    if not candidate.is_relative_to(base_path):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="The folder is outside LOCAL_SYNC_BASE_PATH.")
    if not candidate.is_dir():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="The local path is not a directory.")
    owner = user_id(current_user)
    tenant = active_tenant_id(current_user) or "default"
    store = LocalSyncIndexStore(state_dir / f"{tenant}_{owner}.json")
    return candidate, store


@router.post("/sync-local/preview")
def preview_local_folder_sync(
    payload: LocalSyncRequest,
    current_user: dict = Depends(require_local_sync_user),
    settings: Settings = Depends(get_settings),
) -> dict:
    candidate, store = _resolve_sync_root_and_store(payload.root_dir, current_user, settings)
    return LocalFolderSyncOrchestrator(store).preview(candidate, confirm_deletes=payload.confirm_deletes)


@router.post("/sync-local/apply")
def apply_local_folder_sync(
    payload: LocalSyncRequest,
    current_user: dict = Depends(require_local_sync_user),
    settings: Settings = Depends(get_settings),
    use_case: UploadDocument = Depends(get_upload_document),
) -> dict:
    candidate, store = _resolve_sync_root_and_store(payload.root_dir, current_user, settings)
    base_metadata = build_document_access_metadata(current_user)

    def _upload(file_path: Path, entry, prev: dict | None = None) -> dict:
        next_ver = int(prev.get("version_number", 1)) + 1 if prev else 1
        meta = {
            **base_metadata,
            "source": "local_sync",
            "sync_rel_path": entry.rel_path,
            "content_sha256": entry.sha256,
            "version_number": next_ver,
        }
        with file_path.open("rb") as handle:
            doc = use_case.execute(
                filename=file_path.name,
                mime_type=resolve_mime_type(None, file_path.name),
                file=handle,
                metadata=meta,
                process=payload.process,
                idempotency_key=f"local-sync:{entry.rel_path}:{entry.sha256}",
            )
        return {"document_id": doc.document_id, "version_number": next_ver}

    result = LocalFolderSyncOrchestrator(store).apply(
        candidate,
        on_added=lambda p, e: _upload(p, e, None),
        on_modified=lambda p, e, prev: _upload(p, e, prev),
        confirm_deletes=payload.confirm_deletes,
    )
    return {
        "added_count": result.added_count,
        "modified_count": result.modified_count,
        "unchanged_count": result.unchanged_count,
        "removed_count": result.removed_count,
        "skipped_unsafe": result.skipped_unsafe,
        "versions_created": result.versions_created,
        "pending_deletes": result.pending_deletes,
    }


_INDEXING_RESPONSES = {
    404: {"description": "Not found or not manageable by the caller (indistinguishable)."},
    409: {"description": "Document is being modified."},
    422: {"description": "Extraction limits or no extractable text. A first index stays FAILED; a reindex keeps the previous index."},
    503: {"description": "Local embedding model unavailable."},
}


# /process (Drive) and /reindex (operations) are the same idempotent operation, kept as aliases.
@router.post("/{document_id}/process", response_model=DocumentProcessResponse, responses=_INDEXING_RESPONSES)
@router.post("/{document_id}/reindex", response_model=DocumentProcessResponse, responses=_INDEXING_RESPONSES)
def process_document(
    document_id: str,
    current_user: dict = Depends(require_authenticated_user),
    reader: DocumentReader = Depends(get_document_reader),
    use_case: IngestExistingDocument = Depends(get_ingest_existing_document),
) -> DocumentProcessResponse:
    document = reader.get_by_id(document_id)
    if document is None or not can_manage_document(current_user, document):
        raise DocumentNotFoundError(f"Document {document_id} was not found.")
    use_case.execute(document_id, authorize=lambda locked_document: can_manage_document(current_user, locked_document))
    return DocumentProcessResponse(document_id=document_id, status="PROCESSED")


@router.get("/{document_id}/status", response_model=DocumentStatusResponse,
            responses={404: {"description": "Not found or not visible to the caller (indistinguishable)."}})
def document_status(
    document_id: str,
    current_user: dict = Depends(require_authenticated_user),
    reader: DocumentReader = Depends(get_document_reader),
) -> DocumentStatusResponse:
    document = reader.get_by_id(document_id)
    if document is None:
        raise DocumentNotFoundError(f"Document {document_id} was not found.")
    if not can_access_document(current_user, document):
        raise DocumentNotFoundError(f"Document {document_id} was not found.")
    return DocumentStatusResponse(
        document_id=document.document_id,
        filename=document.filename,
        status=document.status.value,
        mime_type=document.mime_type,
        storage_path=document.storage_path,
    )
