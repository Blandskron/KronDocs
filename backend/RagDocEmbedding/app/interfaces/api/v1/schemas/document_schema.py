from typing import Literal

from pydantic import BaseModel

from app.domain.documents import DocumentStatus


class DocumentProcessResponse(BaseModel):
    document_id: str
    status: Literal["PROCESSED"]


class DocumentStatusResponse(BaseModel):
    document_id: str
    filename: str
    status: DocumentStatus
    mime_type: str
    storage_path: str


class DocumentUploadResponse(BaseModel):
    document_id: str
    filename: str
    status: DocumentStatus
    mime_type: str
    storage_path: str
    metadata: dict


class BatchImportItem(BaseModel):
    path_rel: str
    status: Literal["created", "reused", "rejected", "failed"]
    document_id: str | None = None
    reason: str | None = None


class BatchImportResponse(BaseModel):
    batch_id: str
    created: int
    reused: int
    rejected: int
    failed: int
    items: list[BatchImportItem]
