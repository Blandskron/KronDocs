from datetime import datetime
from json import dumps
from typing import Annotated, Any, Generic, TypeVar

from pydantic import AfterValidator, BaseModel, BeforeValidator, ConfigDict, Field, StringConstraints, field_validator, model_validator


def valid_text(value: str) -> str:
    try:
        value.encode("utf-8")
    except UnicodeError as exc:
        raise ValueError("Text must be valid Unicode.") from exc
    if not value.strip() or any(ord(char) < 32 or ord(char) == 127 for char in value):
        raise ValueError("Text must not be blank or contain control characters.")
    return value


Identifier = Annotated[str, StringConstraints(strict=True, min_length=1, max_length=128), AfterValidator(valid_text)]
T = TypeVar("T")


class Page(BaseModel, Generic[T]):
    items: list[T]
    limit: int
    offset: int
    has_more: bool


class MarkerRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    document_ids: list[Identifier] = Field(min_length=1, max_length=100)


class MarkerResponse(BaseModel):
    document_id: str
    is_favorite: bool


def clean_name(value):
    if not isinstance(value, str):
        raise ValueError("Folder name must be text.")
    return valid_text(value).strip()


FolderName = Annotated[str, StringConstraints(strict=True, min_length=1, max_length=200), BeforeValidator(clean_name)]


def valid_metadata(value: dict) -> dict:
    pending = [(value, 0)]
    while pending:
        item, depth = pending.pop()
        if depth > 16:
            raise ValueError("Metadata exceeds 16 levels.")
        if isinstance(item, dict):
            pending.extend((key, depth + 1) for key in item)
            pending.extend((child, depth + 1) for child in item.values())
        elif isinstance(item, list):
            pending.extend((child, depth + 1) for child in item)
        elif isinstance(item, str) and "\x00" in item:
            raise ValueError("Metadata cannot contain null bytes.")
    try:
        encoded = dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode("utf-8")
    except (ValueError, TypeError, RecursionError, UnicodeError) as exc:
        raise ValueError("Metadata must be valid JSON.") from exc
    if len(encoded) > 16_384:
        raise ValueError("Metadata exceeds 16384 UTF-8 bytes.")
    return value


class FolderInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    @field_validator("metadata", check_fields=False)
    @classmethod
    def validate_metadata(cls, value):
        return valid_metadata(value) if value is not None else value


class FolderCreateRequest(FolderInput):
    name: FolderName
    parent_folder_id: Identifier | None = None
    metadata: dict[str, Any] = Field(default_factory=dict)
    visibility: str = "private"
    area_id: Identifier | None = None


class FolderUpdateRequest(FolderInput):
    name: FolderName | None = None
    metadata: dict[str, Any] | None = None
    visibility: str | None = None
    area_id: Identifier | None = None

    @model_validator(mode="after")
    def validate_changes(self):
        if not self.model_fields_set or (self.model_fields_set == {"area_id"} and self.area_id is None):
            raise ValueError("At least one change is required.")
        for field in self.model_fields_set:
            if field == "area_id":
                continue
            if getattr(self, field) is None:
                raise ValueError("Changes must not be null.")
        return self


class FolderResponse(BaseModel):
    folder_id: str
    name: str
    parent_folder_id: str | None
    owner_user_id: str
    visibility: str = "private"
    area_id: str | None = None
    metadata: dict[str, Any]
    document_count: int = 0
    created_at: datetime | None
    updated_at: datetime | None


class DocumentResponse(BaseModel):
    document_id: str
    filename: str
    mime_type: str
    status: str
    chunk_count: int = 0
    updated_at: datetime | None
    is_favorite: bool = False


class DocumentMoveRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    folder_id: Identifier | None = Field(...)


class DeleteResponse(BaseModel):
    deleted: bool


class CountResponse(BaseModel):
    count: int


class ActionResponse(BaseModel):
    success: bool


class DocumentVersionCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    storage_path: Annotated[str, StringConstraints(strict=True, min_length=1, max_length=1024), AfterValidator(valid_text)]
    content_sha256: Annotated[str, StringConstraints(strict=True, min_length=8, max_length=128), AfterValidator(valid_text)] | None = None
    size_bytes: int = Field(default=0, ge=0, le=2**63 - 1)
    change_summary: str = Field(default="", max_length=500)


class DocumentVersionResponse(BaseModel):
    version_id: str
    document_id: str
    version_number: int
    storage_path: str
    content_sha256: str | None
    size_bytes: int
    change_summary: str
    created_by_user_id: str
    created_at: datetime | None


class DocumentVersionCompareRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    from_version: int = Field(ge=1, le=2**31 - 1)
    to_version: int = Field(ge=1, le=2**31 - 1)
    from_text: str | None = Field(default=None, max_length=200_000)
    to_text: str | None = Field(default=None, max_length=200_000)


class DocumentVersionDiffResponse(BaseModel):
    document_id: str
    from_version: int
    to_version: int
    added_lines: int
    removed_lines: int
    unified_diff: str
    identical: bool


class TagCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: Annotated[str, StringConstraints(strict=True, min_length=1, max_length=64), AfterValidator(valid_text)]
    color: str = "slate"


class TagResponse(BaseModel):
    tag_id: str
    tenant_id: str
    name: str
    color: str
    created_by_user_id: str
    created_at: datetime | None


class DocumentTagAttachRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    tag_id: Identifier
