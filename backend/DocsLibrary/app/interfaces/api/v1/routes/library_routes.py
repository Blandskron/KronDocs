from fastapi import APIRouter, Depends, HTTPException, Query, Response, status

from app.application.use_cases.manage_library import ManageLibrary
from app.interfaces.api.v1.dependencies import get_library_use_case
from app.interfaces.api.v1.schemas.library_schema import (
    ActionResponse,
    CountResponse,
    DeleteResponse,
    DocumentMoveRequest,
    DocumentResponse,
    DocumentTagAttachRequest,
    DocumentVersionCompareRequest,
    DocumentVersionCreateRequest,
    DocumentVersionDiffResponse,
    DocumentVersionResponse,
    Identifier,
    FolderCreateRequest,
    FolderResponse,
    FolderUpdateRequest,
    MarkerRequest,
    MarkerResponse,
    Page,
    TagCreateRequest,
    TagResponse,
)


def private_response(response: Response) -> None:
    response.headers["Cache-Control"] = "private, no-store"


router = APIRouter(
    dependencies=[Depends(private_response)],
    responses={
        401: {"description": "Bearer authentication required."},
        503: {"description": "Current identity unavailable."},
        400: {"description": "Malformed body or invalid application operation."},
        404: {"description": "Resource unavailable to this user."},
        409: {"description": "Resource conflicts with existing state."},
        413: {"description": "Request body exceeds 65536 bytes."},
        422: {"description": "Invalid request; submitted values are omitted from errors."},
        500: {"description": "Internal operation failed; no SQL details are returned."},
    }
)


@router.get(
    "/folders",
    summary="List visible folders at a single level",
    response_model=Page[FolderResponse],
)
def list_folders(
    parent_folder_id: Identifier | None = None,
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0, le=1_000_000),
    use_case: ManageLibrary = Depends(get_library_use_case),
):
    page = use_case.list_folders(parent_folder_id, limit, offset)
    return {**page, "items": [_folder_response(folder) for folder in page["items"]]}


@router.post(
    "/folders",
    summary="Create a folder under an owned parent",
    response_model=FolderResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_folder(payload: FolderCreateRequest, use_case: ManageLibrary = Depends(get_library_use_case)):
    folder = use_case.create_folder(payload)
    if folder is None:
        raise HTTPException(status_code=404, detail="Parent folder not found.")
    return _folder_response(folder)


@router.patch(
    "/folders/{folder_id}",
    summary="Update fields of an owned folder",
    response_model=FolderResponse,
)
def update_folder(
    folder_id: Identifier, payload: FolderUpdateRequest, use_case: ManageLibrary = Depends(get_library_use_case)
):
    folder = use_case.update_folder(folder_id, payload)
    if folder is None:
        raise HTTPException(status_code=404, detail="Folder not found.")
    return _folder_response(folder)


@router.delete(
    "/folders/{folder_id}",
    summary="Delete a folder and its personal links",
    response_model=DeleteResponse,
)
def delete_folder(folder_id: Identifier, use_case: ManageLibrary = Depends(get_library_use_case)):
    return DeleteResponse(deleted=use_case.delete_folder(folder_id))


@router.get(
    "/folders/{folder_id}/documents",
    summary="List visible documents in an owned folder",
    response_model=Page[DocumentResponse],
)
def folder_documents(
    folder_id: Identifier,
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0, le=1_000_000),
    use_case: ManageLibrary = Depends(get_library_use_case),
):
    return _document_page(use_case.list_folder_documents(folder_id, limit, offset))


@router.post(
    "/folders/{folder_id}/documents/{document_id}",
    summary="Associate a visible document with a folder",
    response_model=DeleteResponse,
)
def add_document_to_folder(
    folder_id: Identifier, document_id: Identifier, use_case: ManageLibrary = Depends(get_library_use_case)
):
    return DeleteResponse(deleted=use_case.add_document_to_folder(folder_id, document_id))


@router.delete(
    "/folders/{folder_id}/documents/{document_id}",
    summary="Remove a personal folder association",
    response_model=DeleteResponse,
)
def remove_document_from_folder(
    folder_id: Identifier, document_id: Identifier, use_case: ManageLibrary = Depends(get_library_use_case)
):
    return DeleteResponse(deleted=use_case.remove_document_from_folder(folder_id, document_id))


@router.patch(
    "/library/documents/{document_id}/folder",
    summary="Move all personal links to an explicit destination",
    response_model=ActionResponse,
)
def move_document_to_folder(
    document_id: Identifier,
    payload: DocumentMoveRequest,
    use_case: ManageLibrary = Depends(get_library_use_case),
):
    success = use_case.move_document_to_folder(document_id, payload.folder_id)
    if not success:
        raise HTTPException(status_code=404, detail="Document or folder not found.")
    return ActionResponse(success=True)


@router.get(
    "/library/recent",
    summary="List recently updated processed documents",
    response_model=Page[DocumentResponse],
)
def recent_documents(
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0, le=1_000_000),
    use_case: ManageLibrary = Depends(get_library_use_case),
):
    return _document_page(use_case.list_recent(limit, offset))


@router.get(
    "/library/favorites",
    summary="List visible personal favorites",
    response_model=Page[DocumentResponse],
)
def favorite_documents(
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0, le=1_000_000),
    use_case: ManageLibrary = Depends(get_library_use_case),
):
    return _document_page(use_case.list_favorites(limit, offset))


@router.post(
    "/library/markers",
    summary="Get visible favorite markers in one batch",
    response_model=list[MarkerResponse],
)
def document_markers(payload: MarkerRequest, use_case: ManageLibrary = Depends(get_library_use_case)):
    return use_case.document_markers(payload.document_ids)


def _document_page(page):
    return {**page, "items": [_document_response(document) for document in page["items"]]}


@router.post(
    "/library/favorites/{document_id}",
    summary="Mark a visible document as a favorite",
    response_model=CountResponse,
)
def add_favorite(document_id: Identifier, use_case: ManageLibrary = Depends(get_library_use_case)):
    return CountResponse(count=1 if use_case.add_favorite(document_id) else 0)


@router.delete(
    "/library/favorites/{document_id}",
    summary="Remove a personal favorite",
    response_model=CountResponse,
)
def remove_favorite(document_id: Identifier, use_case: ManageLibrary = Depends(get_library_use_case)):
    return CountResponse(count=1 if use_case.remove_favorite(document_id) else 0)


@router.get(
    "/documents/{document_id}/versions",
    summary="List document versions newest first",
    response_model=list[DocumentVersionResponse],
)
def list_document_versions(document_id: Identifier, use_case: ManageLibrary = Depends(get_library_use_case)):
    return [_version_response(v) for v in use_case.list_document_versions(document_id)]


@router.post(
    "/documents/{document_id}/versions",
    summary="Create a numbered version of a visible document",
    response_model=DocumentVersionResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_document_version(
    document_id: Identifier,
    payload: DocumentVersionCreateRequest,
    use_case: ManageLibrary = Depends(get_library_use_case),
):
    return _version_response(use_case.create_document_version(document_id, payload))


@router.post(
    "/documents/{document_id}/versions/compare",
    summary="Compare two stored version references",
    response_model=DocumentVersionDiffResponse,
)
def compare_document_versions(
    document_id: Identifier,
    payload: DocumentVersionCompareRequest,
    use_case: ManageLibrary = Depends(get_library_use_case),
):
    return DocumentVersionDiffResponse(**use_case.compare_document_versions(document_id, payload))


@router.get(
    "/tags",
    summary="List tags for the active tenant",
    response_model=list[TagResponse],
)
def list_tags(use_case: ManageLibrary = Depends(get_library_use_case)):
    return [_tag_response(t) for t in use_case.list_tags()]


@router.post(
    "/tags",
    summary="Create a normalized tenant tag",
    response_model=TagResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_tag(payload: TagCreateRequest, use_case: ManageLibrary = Depends(get_library_use_case)):
    return _tag_response(use_case.create_tag(payload))


@router.delete(
    "/tags/{tag_id}",
    summary="Delete a tag in the current tenant",
    response_model=DeleteResponse,
)
def delete_tag(tag_id: Identifier, use_case: ManageLibrary = Depends(get_library_use_case)):
    return DeleteResponse(deleted=use_case.delete_tag(tag_id))


@router.get(
    "/documents/{document_id}/tags",
    summary="List current tenant tags for a visible document",
    response_model=list[TagResponse],
)
def list_document_tags(document_id: Identifier, use_case: ManageLibrary = Depends(get_library_use_case)):
    return [_tag_response(t) for t in use_case.list_document_tags(document_id)]


@router.post(
    "/documents/{document_id}/tags",
    summary="Attach an active tenant tag to a visible document",
    response_model=ActionResponse,
)
def attach_document_tag(
    document_id: Identifier,
    payload: DocumentTagAttachRequest,
    use_case: ManageLibrary = Depends(get_library_use_case),
):
    if not use_case.attach_tag_to_document(document_id, payload.tag_id):
        raise HTTPException(status_code=404, detail="Document or tag not found.")
    return ActionResponse(success=True)


@router.delete(
    "/documents/{document_id}/tags/{tag_id}",
    summary="Detach a tag from a visible document",
    response_model=DeleteResponse,
)
def detach_document_tag(
    document_id: Identifier,
    tag_id: Identifier,
    use_case: ManageLibrary = Depends(get_library_use_case),
):
    return DeleteResponse(deleted=use_case.detach_tag_from_document(document_id, tag_id))


def _folder_response(folder) -> FolderResponse:
    return FolderResponse(
        folder_id=str(folder.folder_id),
        name=folder.name,
        parent_folder_id=folder.parent_folder_id,
        owner_user_id=folder.owner_user_id,
        visibility=getattr(folder, "visibility", "private") or "private",
        area_id=getattr(folder, "area_id", None),
        metadata=folder.metadata_ or {},
        document_count=getattr(folder, "document_count", 0),
        created_at=folder.created_at,
        updated_at=folder.updated_at,
    )


def _version_response(version) -> DocumentVersionResponse:
    return DocumentVersionResponse(
        version_id=str(version.version_id),
        document_id=str(version.document_id),
        version_number=int(version.version_number),
        storage_path=version.storage_path,
        content_sha256=version.content_sha256,
        size_bytes=int(version.size_bytes or 0),
        change_summary=version.change_summary or "",
        created_by_user_id=str(version.created_by_user_id),
        created_at=version.created_at,
    )


def _tag_response(tag) -> TagResponse:
    return TagResponse(
        tag_id=str(tag.tag_id),
        tenant_id=str(tag.tenant_id),
        name=tag.name,
        color=tag.color,
        created_by_user_id=str(tag.created_by_user_id),
        created_at=tag.created_at,
    )


def _document_response(document) -> DocumentResponse:
    return DocumentResponse(
        document_id=str(document.document_id),
        filename=document.filename,
        mime_type=document.mime_type,
        status=document.status,
        chunk_count=getattr(document, "chunk_count", 0),
        updated_at=document.updated_at,
        is_favorite=getattr(document, "is_favorite", False),
    )
