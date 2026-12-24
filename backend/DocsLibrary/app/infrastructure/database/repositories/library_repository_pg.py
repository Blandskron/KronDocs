from __future__ import annotations

from contextlib import contextmanager

from sqlalchemy import delete, func, or_, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config.security import (
    active_area_id,
    is_superadmin_user,
    tenant_ids_for_role,
    tenant_memberships,
    user_groups,
    user_id,
)
from app.domain.versioning_and_tags import (
    compute_version_diff,
    max_versions_per_document,
    normalize_tag_name,
    validate_folder_visibility,
    validate_tag_color,
)
from app.shared.errors import ConflictError, NotFoundError, ValidationError
from app.infrastructure.database.models import (
    DocumentEmbeddingModel,
    DocumentAssignmentModel,
    DocumentFavoriteModel,
    DocumentFolderItemModel,
    DocumentFolderModel,
    DocumentModel,
    DocumentTagModel,
    DocumentVersionModel,
    TagModel,
)


class LibraryRepositoryPg:
    def __init__(self, session: Session, current_user: dict) -> None:
        self._session = session
        self._current_user = current_user or {}
        self._owner_user_id = user_id(self._current_user)

    def list_folders(self, parent_folder_id: str | None = None, limit: int = 50, offset: int = 0) -> dict:
        if parent_folder_id is not None and self._folder(parent_folder_id) is None:
            raise NotFoundError("Folder not found.")
        visible_counts = self._apply_document_access_filter(
            self._session.query(
                DocumentFolderItemModel.folder_id.label("folder_id"),
                func.count(DocumentFolderItemModel.document_id).label("document_count"),
            ).join(DocumentModel, DocumentModel.document_id == DocumentFolderItemModel.document_id)
            .filter(DocumentFolderItemModel.owner_user_id == self._owner_user_id)
        ).group_by(DocumentFolderItemModel.folder_id).subquery()
        rows = (
            self._session.query(DocumentFolderModel, func.coalesce(visible_counts.c.document_count, 0))
            .outerjoin(visible_counts, visible_counts.c.folder_id == DocumentFolderModel.folder_id)
            .filter(
                self._visible_folder_clause(),
                DocumentFolderModel.parent_folder_id == parent_folder_id,
            )
            .order_by(DocumentFolderModel.name.asc(), DocumentFolderModel.folder_id.asc())
            .limit(limit + 1).offset(offset)
            .all()
        )
        folders = []
        for folder, document_count in rows[:limit]:
            folder.document_count = int(document_count or 0)
            folders.append(folder)
        return {"items": folders, "limit": limit, "offset": offset, "has_more": len(rows) > limit}

    def create_folder(
        self,
        name: str,
        parent_folder_id: str | None = None,
        metadata: dict | None = None,
        visibility: str = "private",
        area_id: str | None = None,
    ) -> DocumentFolderModel | None:
        if parent_folder_id is not None and self._folder(parent_folder_id) is None:
            return None
        try:
            clean_visibility, clean_area_id = validate_folder_visibility(visibility, area_id)
        except ValueError as exc:
            raise ValidationError(str(exc)) from exc
        self._require_active_area(clean_area_id)
        folder_metadata = dict(metadata or {})
        if clean_visibility != "private":
            tenant_id = self._active_tenant_id()
            if not tenant_id:
                raise ValidationError("Shared folders require an active tenant context.")
            folder_metadata["tenant_id"] = tenant_id
        folder = DocumentFolderModel(
            name=name.strip(),
            parent_folder_id=parent_folder_id,
            owner_user_id=self._owner_user_id,
            visibility=clean_visibility,
            area_id=clean_area_id,
            metadata_=folder_metadata,
        )
        self._session.add(folder)
        self._commit_folder()
        self._session.refresh(folder)
        return folder

    def update_folder(
        self,
        folder_id: str,
        name: str | None = None,
        metadata: dict | None = None,
        visibility: str | None = None,
        area_id: str | None = None,
    ) -> DocumentFolderModel | None:
        folder = self._folder(folder_id)
        if folder is None:
            return None
        if name is not None:
            folder.name = name.strip()
        if metadata is not None:
            replacement = dict(metadata)
            if folder.visibility != "private":
                tenant = (folder.metadata_ or {}).get("tenant_id")
                if not tenant:
                    raise ValidationError("Shared folder has no tenant.")
                replacement["tenant_id"] = tenant
            folder.metadata_ = replacement
        if visibility is not None or area_id is not None:
            target_visibility = visibility if visibility is not None else folder.visibility
            target_area_id = area_id if area_id is not None else folder.area_id
            try:
                clean_visibility, clean_area_id = validate_folder_visibility(target_visibility, target_area_id)
            except ValueError as exc:
                raise ValidationError(str(exc)) from exc
            self._require_active_area(clean_area_id)
            folder.visibility = clean_visibility
            folder.area_id = clean_area_id
            if clean_visibility != "private":
                tenant_id = self._active_tenant_id()
                if not tenant_id:
                    raise ValidationError("Shared folders require an active tenant context.")
                updated_meta = dict(folder.metadata_ or {})
                updated_meta["tenant_id"] = tenant_id
                folder.metadata_ = updated_meta
        self._commit_folder()
        self._session.refresh(folder)
        return folder

    def _commit_folder(self) -> None:
        try:
            self._session.commit()
        except IntegrityError as exc:
            self._session.rollback()
            constraint = getattr(getattr(exc.orig, "diag", None), "constraint_name", None)
            if constraint in ("document_folders_owner_root_name_unique", "document_folders_owner_child_name_unique"):
                raise ConflictError("Folder name already exists at this level.") from exc
            if constraint in ("document_folders_parent_owner_fkey", "document_folders_parent_folder_id_fkey"):
                raise NotFoundError("Parent folder not found.") from exc
            if constraint == "document_folders_name_nonblank_check":
                raise ValidationError("Folder name must not be blank.") from exc
            raise
        except Exception:
            self._session.rollback()
            raise

    def delete_folder(self, folder_id: str) -> bool:
        with self._write_transaction():
            return self._session.execute(delete(DocumentFolderModel).where(
                DocumentFolderModel.folder_id == folder_id,
                DocumentFolderModel.owner_user_id == self._owner_user_id,
            ).returning(DocumentFolderModel.folder_id)).scalar_one_or_none() is not None

    def list_folder_documents(self, folder_id: str, limit: int = 50, offset: int = 0) -> dict:
        if self._folder(folder_id) is None:
            raise NotFoundError("Folder not found.")
        documents = (
            self._accessible_documents_query()
            .join(DocumentFolderItemModel, DocumentFolderItemModel.document_id == DocumentModel.document_id)
            .filter(
                DocumentFolderItemModel.folder_id == folder_id,
                DocumentFolderItemModel.owner_user_id == self._owner_user_id,
            )
            .order_by(DocumentFolderItemModel.added_at.desc(), DocumentModel.document_id.desc())
            .limit(limit + 1).offset(offset)
            .all()
        )
        return self._document_page(documents, limit, offset)

    def add_document_to_folder(self, folder_id: str, document_id: str) -> bool:
        with self._write_transaction():
            self._lock_document_organization(document_id)
            if not self._lock_document(document_id) or not self._lock_folder(folder_id):
                return False
            self._insert_folder_item(folder_id, document_id)
            return True

    def remove_document_from_folder(self, folder_id: str, document_id: str) -> bool:
        with self._write_transaction():
            self._lock_document_organization(document_id)
            if not self._lock_document(document_id, require_access=False) or not self._lock_folder(folder_id):
                return False
            return self._session.execute(delete(DocumentFolderItemModel).where(
                DocumentFolderItemModel.folder_id == folder_id,
                DocumentFolderItemModel.document_id == document_id,
                DocumentFolderItemModel.owner_user_id == self._owner_user_id,
            ).returning(DocumentFolderItemModel.document_id)).scalar_one_or_none() is not None

    def list_recent(self, limit: int = 50, offset: int = 0) -> dict:
        documents = (
            self._accessible_documents_query()
            .filter(DocumentModel.status == "PROCESSED")
            .order_by(DocumentModel.updated_at.desc(), DocumentModel.document_id.desc())
            .limit(limit + 1).offset(offset)
            .all()
        )
        return self._document_page(documents, limit, offset)

    def list_favorites(self, limit: int = 50, offset: int = 0) -> dict:
        documents = (
            self._accessible_documents_query()
            .join(DocumentFavoriteModel, DocumentFavoriteModel.document_id == DocumentModel.document_id)
            .filter(DocumentFavoriteModel.owner_user_id == self._owner_user_id)
            .order_by(DocumentFavoriteModel.created_at.desc(), DocumentModel.document_id.desc())
            .limit(limit + 1).offset(offset)
            .all()
        )
        return self._document_page(documents, limit, offset)

    def _document_page(self, rows, limit, offset):
        return {"items": self._attach_chunk_counts(rows[:limit]), "limit": limit, "offset": offset, "has_more": len(rows) > limit}

    def document_markers(self, document_ids: list[str]) -> list[dict]:
        favorite = select(1).where(
            DocumentFavoriteModel.document_id == DocumentModel.document_id,
            DocumentFavoriteModel.owner_user_id == self._owner_user_id,
        ).exists()
        rows = self._apply_document_access_filter(self._session.query(DocumentModel.document_id, favorite.label("is_favorite"))).filter(
            DocumentModel.document_id.in_(document_ids),
        ).order_by(DocumentModel.document_id).all()
        return [{"document_id": identifier, "is_favorite": marked} for identifier, marked in rows]

    def add_favorite(self, document_id: str) -> bool:
        with self._write_transaction():
            self._lock_document_organization(document_id)
            if not self._lock_document(document_id):
                return False
            self._session.execute(insert(DocumentFavoriteModel).values(
                document_id=document_id, owner_user_id=self._owner_user_id,
            ).on_conflict_do_nothing(index_elements=["document_id", "owner_user_id"]))
            return True

    def move_document_to_folder(self, document_id: str, folder_id: str | None) -> bool:
        with self._write_transaction():
            self._lock_document_organization(document_id)
            if not self._lock_document(document_id):
                return False
            if folder_id is not None and not self._lock_folder(folder_id):
                return False
            self._session.execute(delete(DocumentFolderItemModel).where(
                DocumentFolderItemModel.document_id == document_id,
                DocumentFolderItemModel.owner_user_id == self._owner_user_id,
            ))
            if folder_id is not None:
                self._insert_folder_item(folder_id, document_id)
            return True

    def remove_favorite(self, document_id: str) -> bool:
        with self._write_transaction():
            self._lock_document_organization(document_id)
            if not self._lock_document(document_id, require_access=False):
                return False
            return self._session.execute(delete(DocumentFavoriteModel).where(
                DocumentFavoriteModel.document_id == document_id,
                DocumentFavoriteModel.owner_user_id == self._owner_user_id,
            ).returning(DocumentFavoriteModel.document_id)).scalar_one_or_none() is not None

    def list_document_versions(self, document_id: str) -> list[DocumentVersionModel]:
        if self._accessible_documents_query().with_entities(DocumentModel.document_id).filter(
            DocumentModel.document_id == document_id
        ).first() is None:
            raise NotFoundError("Document not found.")
        return (
            self._session.query(DocumentVersionModel)
            .filter(DocumentVersionModel.document_id == document_id)
            .order_by(DocumentVersionModel.version_number.desc())
            .all()
        )

    def create_document_version(
        self,
        document_id: str,
        *,
        storage_path: str,
        content_sha256: str | None = None,
        size_bytes: int = 0,
        change_summary: str = "",
    ) -> DocumentVersionModel:
        with self._write_transaction():
            self._lock_document_organization(document_id)
            if not self._lock_document(document_id):
                raise NotFoundError("Document not found.")
            # Version numbers are shared across editors, unlike personal folder links.
            self._session.execute(text("""
                SELECT pg_advisory_xact_lock(hashtextextended(
                    'blandskron.library.version:' || :document, 0))
            """), {"document": document_id})
            current_max = (
                self._session.query(func.coalesce(func.max(DocumentVersionModel.version_number), 0))
                .filter(DocumentVersionModel.document_id == document_id)
                .scalar()
            )
            next_number = int(current_max or 0) + 1
            version = DocumentVersionModel(
                document_id=document_id,
                version_number=next_number,
                storage_path=storage_path.strip(),
                content_sha256=(content_sha256 or "").strip() or None,
                size_bytes=max(0, int(size_bytes)),
                change_summary=(change_summary or "").strip(),
                created_by_user_id=self._owner_user_id,
            )
            self._session.add(version)
            self._session.flush()
            limit = max_versions_per_document()
            excess = (
                self._session.query(DocumentVersionModel.version_id)
                .filter(DocumentVersionModel.document_id == document_id)
                .order_by(DocumentVersionModel.version_number.desc())
                .offset(limit)
                .all()
            )
            if excess:
                old_ids = [row[0] for row in excess]
                self._session.execute(delete(DocumentVersionModel).where(DocumentVersionModel.version_id.in_(old_ids)))
            self._session.refresh(version)
            self._session.expunge(version)
        return version

    def compare_document_versions(
        self,
        document_id: str,
        *,
        from_version: int,
        to_version: int,
        from_text: str | None = None,
        to_text: str | None = None,
    ) -> dict:
        if self._accessible_documents_query().filter(DocumentModel.document_id == document_id).first() is None:
            raise NotFoundError("Document not found.")
        rows = (
            self._session.query(DocumentVersionModel)
            .filter(
                DocumentVersionModel.document_id == document_id,
                DocumentVersionModel.version_number.in_([from_version, to_version]),
            )
            .all()
        )
        by_num = {row.version_number: row for row in rows}
        v_from = by_num.get(from_version)
        v_to = by_num.get(to_version)
        if v_from is None or v_to is None:
            raise NotFoundError("Requested document version not found.")

        def _fallback_snapshot(v: DocumentVersionModel) -> str:
            return (
                f"storage_path: {v.storage_path}\n"
                f"content_sha256: {v.content_sha256 or ''}\n"
                f"size_bytes: {v.size_bytes}\n"
                f"change_summary: {v.change_summary}"
            )

        diff = compute_version_diff(
            from_text if from_text is not None else _fallback_snapshot(v_from),
            to_text if to_text is not None else _fallback_snapshot(v_to),
            from_label=f"v{from_version}",
            to_label=f"v{to_version}",
        )
        return {
            "document_id": document_id,
            "from_version": from_version,
            "to_version": to_version,
            "added_lines": diff.added_lines,
            "removed_lines": diff.removed_lines,
            "unified_diff": diff.unified_diff,
            "identical": diff.identical,
        }

    def list_tags(self) -> list[TagModel]:
        tenant_id = self._active_tenant_id()
        if not tenant_id:
            return []
        return (
            self._session.query(TagModel)
            .filter(TagModel.tenant_id == tenant_id)
            .order_by(TagModel.name.asc(), TagModel.tag_id.asc())
            .all()
        )

    def create_tag(self, name: str, color: str = "slate") -> TagModel:
        tenant_id = self._active_tenant_id()
        if not tenant_id:
            raise ValidationError("Active tenant context is required to create tags.")
        try:
            clean_name = normalize_tag_name(name)
            clean_color = validate_tag_color(color)
        except ValueError as exc:
            raise ValidationError(str(exc)) from exc
        tag = TagModel(
            tenant_id=tenant_id,
            name=clean_name,
            color=clean_color,
            created_by_user_id=self._owner_user_id,
        )
        self._session.add(tag)
        try:
            self._session.commit()
        except IntegrityError as exc:
            self._session.rollback()
            if getattr(getattr(exc.orig, "diag", None), "constraint_name", None) == "tags_tenant_lower_name_uidx":
                raise ConflictError("Tag name already exists in this tenant.") from exc
            raise
        except Exception:
            self._session.rollback()
            raise
        self._session.refresh(tag)
        return tag

    def delete_tag(self, tag_id: str) -> bool:
        tenant_id = self._active_tenant_id()
        if not tenant_id:
            return False
        with self._write_transaction():
            return (
                self._session.execute(
                    delete(TagModel)
                    .where(TagModel.tag_id == tag_id, TagModel.tenant_id == tenant_id)
                    .returning(TagModel.tag_id)
                ).scalar_one_or_none()
                is not None
            )

    def _tag_document_visible(self, document_id: str, tenant_id: str | None) -> bool:
        if not tenant_id:
            return False
        scope = func.coalesce(DocumentModel.tenant_id, DocumentModel.metadata_["tenant_id"].astext)
        return self._accessible_documents_query().with_entities(DocumentModel.document_id).filter(
            DocumentModel.document_id == document_id, or_(scope == tenant_id, scope.is_(None)),
        ).first() is not None

    def list_document_tags(self, document_id: str) -> list[TagModel]:
        tenant_id = self._active_tenant_id()
        if not self._tag_document_visible(document_id, tenant_id):
            raise NotFoundError("Document not found.")
        return (
            self._session.query(TagModel)
            .join(DocumentTagModel, DocumentTagModel.tag_id == TagModel.tag_id)
            .filter(DocumentTagModel.document_id == document_id, TagModel.tenant_id == tenant_id)
            .order_by(TagModel.name.asc(), TagModel.tag_id.asc())
            .all()
        )

    def attach_tag_to_document(self, document_id: str, tag_id: str) -> bool:
        tenant_id = self._active_tenant_id()
        if not tenant_id:
            return False
        with self._write_transaction():
            self._lock_document_organization(document_id)
            if not self._lock_document(document_id, require_access=False):
                return False
            if not self._tag_document_visible(document_id, tenant_id):
                return False
            tag = (
                self._session.query(TagModel)
                .filter(TagModel.tag_id == tag_id, TagModel.tenant_id == tenant_id)
                .first()
            )
            if tag is None:
                return False
            self._session.execute(
                insert(DocumentTagModel)
                .values(document_id=document_id, tag_id=tag_id, tagged_by_user_id=self._owner_user_id)
                .on_conflict_do_nothing(index_elements=["document_id", "tag_id"])
            )
            return True

    def detach_tag_from_document(self, document_id: str, tag_id: str) -> bool:
        tenant_id = self._active_tenant_id()
        if not tenant_id:
            return False
        with self._write_transaction():
            self._lock_document_organization(document_id)
            if not self._lock_document(document_id, require_access=False):
                return False
            if not self._tag_document_visible(document_id, tenant_id):
                return False
            tag_exists = (
                self._session.query(TagModel.tag_id)
                .filter(TagModel.tag_id == tag_id, TagModel.tenant_id == tenant_id)
                .first()
            )
            if tag_exists is None:
                return False
            return (
                self._session.execute(
                    delete(DocumentTagModel)
                    .where(DocumentTagModel.document_id == document_id, DocumentTagModel.tag_id == tag_id)
                    .returning(DocumentTagModel.tag_id)
                ).scalar_one_or_none()
                is not None
            )

    def _active_tenant_id(self) -> str | None:
        raw = self._current_user.get("active_tenant_id")
        if raw:
            return str(raw)
        memberships = tenant_memberships(self._current_user)
        if len(memberships) == 1 and memberships[0].get("tenant_id"):
            return str(memberships[0]["tenant_id"])
        return None

    def _visible_folder_clause(self):
        clauses = [DocumentFolderModel.owner_user_id == self._owner_user_id]
        tenant_id = self._active_tenant_id()
        if tenant_id:
            folder_tenant = DocumentFolderModel.metadata_["tenant_id"].astext
            clauses.append(
                (DocumentFolderModel.visibility == "company") & (folder_tenant == tenant_id)
            )
            area_id = active_area_id(self._current_user)
            if area_id:
                clauses.append(
                    (DocumentFolderModel.visibility == "area")
                    & (folder_tenant == tenant_id)
                    & (DocumentFolderModel.area_id == area_id)
                )
        return or_(*clauses)

    def _require_active_area(self, area_id: str | None) -> None:
        # The area is stored next to the active tenant, so it must belong to that membership.
        if area_id is not None and area_id != active_area_id(self._current_user):
            raise ValidationError("Folders can only be shared with your active area.")

    @contextmanager
    def _write_transaction(self):
        try:
            yield
            self._session.commit()
        except Exception:
            self._session.rollback()
            raise

    def _lock_document_organization(self, document_id: str) -> None:
        # Protocol shared with GoogleDriveRepository: advisory -> document -> folder -> markers.
        self._session.execute(text("""
            SELECT pg_advisory_xact_lock(hashtextextended(
                'blandskron.library.document:' || :owner || ':' || :document, 0))
        """), {"owner": self._owner_user_id, "document": document_id})

    def _lock_document(self, document_id: str, *, require_access: bool = True) -> bool:
        # The runtime has no UPDATE privilege on documents, even for acquiring a row lock.
        if not self._session.scalar(text("SELECT public.library_lock_document_reference(:id)"), {"id": document_id}):
            return False
        return not require_access or self._accessible_documents_query().filter(DocumentModel.document_id == document_id).populate_existing().first() is not None

    def _lock_folder(self, folder_id: str) -> bool:
        # Root first: a cascading ancestor delete must wait before touching any links.
        identifiers = self._session.scalars(text("""
            WITH RECURSIVE ancestry AS (
                SELECT folder_id, parent_folder_id, 0 AS depth FROM document_folders
                WHERE folder_id=:folder AND owner_user_id=:owner
                UNION ALL
                SELECT p.folder_id, p.parent_folder_id, a.depth + 1
                FROM document_folders p JOIN ancestry a ON p.folder_id=a.parent_folder_id
                WHERE p.owner_user_id=:owner
            )
            SELECT f.folder_id FROM document_folders f JOIN ancestry a ON a.folder_id=f.folder_id
            ORDER BY a.depth DESC FOR KEY SHARE OF f
        """), {"folder": folder_id, "owner": self._owner_user_id}).all()
        return folder_id in identifiers

    def _insert_folder_item(self, folder_id: str, document_id: str) -> None:
        self._session.execute(insert(DocumentFolderItemModel).values(
            folder_id=folder_id, document_id=document_id, owner_user_id=self._owner_user_id,
        ).on_conflict_do_nothing(index_elements=["folder_id", "document_id"]))

    def _folder(self, folder_id: str) -> DocumentFolderModel | None:
        return (
            self._session.query(DocumentFolderModel)
            .filter(DocumentFolderModel.folder_id == folder_id, DocumentFolderModel.owner_user_id == self._owner_user_id)
            .first()
        )

    def _attach_chunk_counts(self, documents: list[DocumentModel]) -> list[DocumentModel]:
        document_ids = [str(document.document_id) for document in documents]
        if not document_ids:
            return documents
        rows = (
            self._session.query(DocumentEmbeddingModel.document_id, func.count(DocumentEmbeddingModel.chunk_id))
            .filter(DocumentEmbeddingModel.document_id.in_(document_ids))
            .group_by(DocumentEmbeddingModel.document_id)
            .all()
        )
        counts = {str(document_id): int(count or 0) for document_id, count in rows}
        favorites = set(self._session.scalars(select(DocumentFavoriteModel.document_id).where(
            DocumentFavoriteModel.document_id.in_(document_ids), DocumentFavoriteModel.owner_user_id == self._owner_user_id,
        )))
        for document in documents:
            document.chunk_count = counts.get(str(document.document_id), 0)
            document.is_favorite = document.document_id in favorites
        return documents

    def _accessible_documents_query(self):
        return self._apply_document_access_filter(self._session.query(DocumentModel))

    def _apply_document_access_filter(self, statement):
        tenant_id = func.coalesce(DocumentModel.tenant_id, DocumentModel.metadata_["tenant_id"].astext)
        statement = statement.filter(tenant_id == self._current_user.get("active_tenant_id"))
        if is_superadmin_user(self._current_user):
            return statement

        current_user_id = user_id(self._current_user)
        assignment = DocumentAssignmentModel
        active_assignment = select(1).where(
            assignment.document_id == DocumentModel.document_id,
            assignment.status.not_in(("CANCELLED", "EXPIRED")),
            or_(assignment.assigned_to_user_id == current_user_id, assignment.assigned_by_user_id == current_user_id),
        ).exists()
        owner_id = func.coalesce(DocumentModel.owner_user_id, DocumentModel.metadata_["owner_user_id"].astext)
        clauses = [owner_id == current_user_id, active_assignment]
        admin_tenant_ids = tenant_ids_for_role(self._current_user, "TENANT_ADMIN")
        if admin_tenant_ids:
            clauses.append(tenant_id.in_(admin_tenant_ids))
        groups = user_groups(self._current_user)
        if groups:
            member_tenant_ids = [str(membership["tenant_id"]) for membership in tenant_memberships(self._current_user)
                                 if membership.get("tenant_id")]
            clauses.append(
                or_(tenant_id.is_(None), tenant_id.in_(member_tenant_ids))
                & or_(*(DocumentModel.metadata_.contains({"owner_groups": [group]}) for group in groups))
            )
        return statement.filter(or_(*clauses))
