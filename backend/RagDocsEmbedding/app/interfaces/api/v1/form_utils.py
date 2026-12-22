import json
from pathlib import Path

from fastapi import UploadFile

from app.shared.constants import MAX_METADATA_BYTES, SUPPORTED_MIME_TYPES
from app.shared.errors import PayloadTooLarge, UnsupportedMediaType, ValidationError

# Browsers and OSes often declare octet-stream, text/x-markdown or application/vnd.ms-excel (.csv on
# Windows); the extension then decides. Unknown pairs are refused before anything is stored.
EXTENSION_MIME_TYPES = {
    ".pdf": "application/pdf",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ".txt": "text/plain",
    ".md": "text/markdown",
    ".markdown": "text/markdown",
    ".csv": "text/csv",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".tif": "image/tiff",
    ".tiff": "image/tiff",
}


def parse_metadata(metadata: str | None) -> dict:
    if not metadata:
        return {}
    if len(metadata.encode("utf-8")) > MAX_METADATA_BYTES:
        raise PayloadTooLarge("Document metadata exceeds 64 KiB.")
    try:
        payload = json.loads(metadata)
    except json.JSONDecodeError as exc:
        raise ValidationError("metadata must be a valid JSON object.") from exc
    if not isinstance(payload, dict):
        raise ValidationError("metadata must be a valid JSON object.")
    return payload


def resolve_mime_type(declared: str | None, filename: str | None) -> str:
    clean = (declared or "").split(";", 1)[0].strip().lower()
    if clean in SUPPORTED_MIME_TYPES:
        return clean
    by_extension = EXTENSION_MIME_TYPES.get(Path(filename or "").suffix.lower())
    if by_extension is None:
        raise UnsupportedMediaType("Unsupported document type.")
    return by_extension


def detect_mime_type(file: UploadFile) -> str:
    return resolve_mime_type(file.content_type, file.filename)
