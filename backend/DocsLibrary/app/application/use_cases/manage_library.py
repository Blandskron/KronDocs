class ManageLibrary:
    def __init__(self, repository) -> None:
        self._repository = repository

    def list_folders(self, parent_folder_id=None, limit=50, offset=0):
        return self._repository.list_folders(parent_folder_id, limit, offset)

    def create_folder(self, payload):
        return self._repository.create_folder(
            payload.name,
            payload.parent_folder_id,
            payload.metadata,
            visibility=payload.visibility,
            area_id=payload.area_id,
        )

    def update_folder(self, folder_id, payload):
        return self._repository.update_folder(
            folder_id,
            payload.name,
            payload.metadata,
            visibility=payload.visibility,
            area_id=payload.area_id,
        )

    def delete_folder(self, folder_id):
        return self._repository.delete_folder(folder_id)

    def list_folder_documents(self, folder_id, limit=50, offset=0):
        return self._repository.list_folder_documents(folder_id, limit, offset)

    def add_document_to_folder(self, folder_id, document_id):
        return self._repository.add_document_to_folder(folder_id, document_id)

    def remove_document_from_folder(self, folder_id, document_id):
        return self._repository.remove_document_from_folder(folder_id, document_id)

    def move_document_to_folder(self, document_id, folder_id):
        return self._repository.move_document_to_folder(document_id, folder_id)

    def list_recent(self, limit=50, offset=0):
        return self._repository.list_recent(limit, offset)

    def list_favorites(self, limit=50, offset=0):
        return self._repository.list_favorites(limit, offset)

    def document_markers(self, document_ids):
        return self._repository.document_markers(document_ids)

    def add_favorite(self, document_id):
        return self._repository.add_favorite(document_id)

    def remove_favorite(self, document_id):
        return self._repository.remove_favorite(document_id)

    def list_document_versions(self, document_id):
        return self._repository.list_document_versions(document_id)

    def create_document_version(self, document_id, payload):
        return self._repository.create_document_version(
            document_id,
            storage_path=payload.storage_path,
            content_sha256=payload.content_sha256,
            size_bytes=payload.size_bytes,
            change_summary=payload.change_summary,
        )

    def compare_document_versions(self, document_id, payload):
        return self._repository.compare_document_versions(
            document_id,
            from_version=payload.from_version,
            to_version=payload.to_version,
            from_text=payload.from_text,
            to_text=payload.to_text,
        )

    def list_tags(self):
        return self._repository.list_tags()

    def create_tag(self, payload):
        return self._repository.create_tag(payload.name, payload.color)

    def delete_tag(self, tag_id):
        return self._repository.delete_tag(tag_id)

    def list_document_tags(self, document_id):
        return self._repository.list_document_tags(document_id)

    def attach_tag_to_document(self, document_id, tag_id):
        return self._repository.attach_tag_to_document(document_id, tag_id)

    def detach_tag_from_document(self, document_id, tag_id):
        return self._repository.detach_tag_from_document(document_id, tag_id)
