import mimetypes
import os
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, Response, UploadFile, status
from pydantic import BaseModel, Field

from app.application.documents.ports.document_reader import DocumentReader
from app.application.documents.use_cases.import_markdown_batch import ImportMarkdownBatch
from app.application.documents.use_cases.ingest_existing_document import IngestExistingDocument
from app.application.documents.use_cases.sync_local_folder import LocalFolderSyncOrchestrator, LocalSyncIndexStore
from app.application.documents.use_cases.upload_document import UploadDocument
from app.config.security import (
    build_document_access_metadata,
    can_access_document,
    can_manage_document,
    require_authenticated_user,
    require_upload_user,
)
from app.domain.documents.exceptions import DocumentNotFoundError
from app.interfaces.api.v1.dependencies import get_document_reader, get_ingest_existing_document, get_upload_document
from app.interfaces.api.v1.form_utils import detect_mime_type, parse_metadata
from app.interfaces.api.v1.schemas.document_schema import (
    DocumentProcessResponse,
    DocumentStatusResponse,
    DocumentUploadResponse,
)

router = APIRouter()


def _is_async_ingest_enabled() -> bool:
    return os.environ.get("ASYNC_INGEST_ENABLED", "false").strip().lower() in {"1", "true", "yes"}


@router.post(
    "/upload", response_model=DocumentUploadResponse,
    responses={409: {"description": "La empresa o el área cambió. Recargar sesión antes de reintentar."}},
)
def upload_document(
    file: UploadFile = File(...),
    metadata: str | None = Form(default=None),
    process: bool = Form(default=True),
    current_user: dict = Depends(require_upload_user),
    use_case: UploadDocument = Depends(get_upload_document),
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    response: Response = None,  # type: ignore[assignment]
) -> DocumentUploadResponse:
    document_metadata = {
        **parse_metadata(metadata),
        **build_document_access_metadata(current_user),
    }
    clean_key = idempotency_key if isinstance(idempotency_key, str) else None
    async_mode = _is_async_ingest_enabled()
    effective_process = False if async_mode else process
    document = use_case.execute(
        filename=file.filename or "document",
        mime_type=detect_mime_type(file),
        file=file.file,
        metadata=document_metadata,
        process=effective_process,
        idempotency_key=clean_key,
    )
    if response is not None and async_mode and document.status.value == "PENDING":
        response.status_code = status.HTTP_202_ACCEPTED
    return DocumentUploadResponse(
        document_id=document.document_id,
        filename=document.filename,
        status=document.status.value,
        mime_type=document.mime_type,
        storage_path=document.storage_path,
        metadata=document.metadata or {},
    )


@router.post("/import-batch")
def import_markdown_batch(
    files: list[UploadFile] = File(...),
    process: bool = Form(default=True),
    current_user: dict = Depends(require_upload_user),
    use_case: UploadDocument = Depends(get_upload_document),
) -> dict:
    batch_use_case = ImportMarkdownBatch(use_case)
    base_metadata = build_document_access_metadata(current_user)
    if len(files) == 1 and (files[0].filename or "").lower().endswith(".zip"):
        raw = files[0].file.read(25 * 1024 * 1024)
        return batch_use_case.execute_zip(raw, base_metadata=base_metadata, process=process).to_dict()
    entries = [(item.filename or "note.md", item.file.read(5 * 1024 * 1024)) for item in files]
    return batch_use_case.execute_files(entries, base_metadata=base_metadata, process=process).to_dict()


class LocalSyncRequest(BaseModel):
    root_dir: str = Field(..., min_length=1, max_length=1024)
    confirm_deletes: bool = False
    process: bool = True


def _resolve_sync_root_and_store(root_dir: str, current_user: dict) -> tuple[Path, LocalSyncIndexStore]:
    candidate = Path(root_dir).resolve()
    allowed_base = os.environ.get("LOCAL_SYNC_BASE_PATH", "").strip()
    if allowed_base:
        base_path = Path(allowed_base).resolve()
        try:
            candidate.relative_to(base_path)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="La carpeta solicitada está fuera de LOCAL_SYNC_BASE_PATH.",
            ) from exc
    if not candidate.is_dir():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="La ruta local indicada no es un directorio válido.",
        )
    owner = str(current_user.get("id") or current_user.get("user_id") or "default")
    tenant = str(current_user.get("active_tenant_id") or "default")
    state_dir = Path(os.environ.get("LOCAL_SYNC_STATE_DIR", "./documents/.sync_state")).resolve()
    store = LocalSyncIndexStore(state_dir / f"{tenant}_{owner}.json")
    return candidate, store


@router.post("/sync-local/preview")
def preview_local_folder_sync(
    payload: LocalSyncRequest,
    current_user: dict = Depends(require_upload_user),
) -> dict:
    candidate, store = _resolve_sync_root_and_store(payload.root_dir, current_user)
    return LocalFolderSyncOrchestrator(store).preview(candidate, confirm_deletes=payload.confirm_deletes)


@router.post("/sync-local/apply")
def apply_local_folder_sync(
    payload: LocalSyncRequest,
    current_user: dict = Depends(require_upload_user),
    use_case: UploadDocument = Depends(get_upload_document),
) -> dict:
    candidate, store = _resolve_sync_root_and_store(payload.root_dir, current_user)
    base_metadata = build_document_access_metadata(current_user)

    def _upload(file_path: Path, entry, prev: dict | None = None) -> dict:
        mime, _ = mimetypes.guess_type(str(file_path))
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
                mime_type=mime or "application/octet-stream",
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


@router.post(
    "/{document_id}/process", response_model=DocumentProcessResponse,
    responses={409: {"description": "Document is being modified."}},
)
@router.post(
    "/{document_id}/reindex", response_model=DocumentProcessResponse,
    responses={409: {"description": "Document is being modified."}},
)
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


@router.get("/{document_id}/status", response_model=DocumentStatusResponse)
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
