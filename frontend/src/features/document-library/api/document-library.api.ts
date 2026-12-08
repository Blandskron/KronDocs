import type { MaybeClient } from "@/shared/api/types.ts";
import { requireClient } from "@/shared/api/types.ts";
interface DocumentDto {
  document_id?: string;
  filename?: string;
  mime_type?: string;
  status?: string;
  chunk_count?: number;
  updated_at?: string;
  is_favorite?: boolean;
}
interface FolderDto {
  folder_id?: string;
  name?: string;
  parent_folder_id?: string;
  owner_user_id?: string;
  visibility?: "private" | "area" | "company";
  area_id?: string | null;
  metadata?: Record<string, unknown>;
  document_count?: number;
  created_at?: string;
  updated_at?: string;
}
interface DocumentVersionDto {
  version_id?: string;
  document_id?: string;
  version_number?: number;
  storage_path?: string;
  content_sha256?: string | null;
  size_bytes?: number;
  change_summary?: string;
  created_by_user_id?: string;
  created_at?: string;
}
interface DocumentVersionDiffDto {
  document_id?: string;
  from_version?: number;
  to_version?: number;
  added_lines?: number;
  removed_lines?: number;
  unified_diff?: string;
  identical?: boolean;
}
interface TagDto {
  tag_id?: string;
  tenant_id?: string;
  name?: string;
  color?: string;
  created_by_user_id?: string;
  created_at?: string;
}
interface PageDto<T> {
  items: T[];
  limit: number;
  offset: number;
  has_more: boolean;
}
function normalizeDocument(document: DocumentDto = {}) {
  return {
    documentId: document.document_id || "",
    filename: document.filename || "documento",
    mimeType: document.mime_type || "",
    status: document.status || "UNKNOWN",
    chunkCount: Number(document.chunk_count || 0),
    updatedAt: document.updated_at || "",
    isFavorite: document.is_favorite === true,
  };
}

function normalizeFolder(folder: FolderDto = {}) {
  return {
    folderId: folder.folder_id || "",
    name: folder.name || "Carpeta",
    parentFolderId: folder.parent_folder_id || null,
    ownerUserId: folder.owner_user_id || "",
    visibility: folder.visibility || "private",
    areaId: folder.area_id || null,
    metadata: folder.metadata || {},
    documentCount: Number(folder.document_count ?? 0),
    createdAt: folder.created_at || "",
    updatedAt: folder.updated_at || "",
  };
}

function normalizeVersion(version: DocumentVersionDto = {}) {
  return {
    versionId: version.version_id || "",
    documentId: version.document_id || "",
    versionNumber: Number(version.version_number ?? 0),
    storagePath: version.storage_path || "",
    contentSha256: version.content_sha256 || null,
    sizeBytes: Number(version.size_bytes ?? 0),
    changeSummary: version.change_summary || "",
    createdByUserId: version.created_by_user_id || "",
    createdAt: version.created_at || "",
  };
}

function normalizeTag(tag: TagDto = {}) {
  return {
    tagId: tag.tag_id || "",
    tenantId: tag.tenant_id || "",
    name: tag.name || "",
    color: tag.color || "slate",
    createdByUserId: tag.created_by_user_id || "",
    createdAt: tag.created_at || "",
  };
}

function normalizePage<T, R>(payload: PageDto<T>, normalize: (value: T) => R) {
  if (
    !payload ||
    !Array.isArray(payload.items) ||
    !Number.isInteger(payload.limit) ||
    payload.limit < 1 ||
    !Number.isInteger(payload.offset) ||
    payload.offset < 0 ||
    typeof payload.has_more !== "boolean"
  ) {
    throw new Error(
      "Respuesta de biblioteca incompatible. Actualiza la aplicación y el servicio juntos.",
    );
  }
  return {
    items: payload.items.map(normalize),
    limit: payload.limit,
    offset: payload.offset,
    hasMore: payload.has_more,
  };
}

function pageParams({ limit = 50, offset = 0 } = {}) {
  return new URLSearchParams({ limit: String(limit), offset: String(offset) });
}

export function listFolders(
  apiClient: MaybeClient,
  parentFolderId: string | null = null,
  page = {},
) {
  const params = pageParams(page);
  if (parentFolderId) params.set("parent_folder_id", parentFolderId);

  return requireClient(apiClient)<PageDto<FolderDto>>(
    `/api/v1/folders?${params.toString()}`,
    {
      method: "GET",
    },
  ).then((payload) => normalizePage(payload, normalizeFolder));
}

export function createFolder(
  apiClient: MaybeClient,
  {
    name,
    parentFolderId = null,
    metadata = {},
    visibility = "private",
    areaId = null,
  }: {
    name: string;
    parentFolderId?: string | null;
    metadata?: Record<string, unknown>;
    visibility?: "private" | "area" | "company";
    areaId?: string | null;
  },
) {
  return requireClient(apiClient)<Parameters<typeof normalizeFolder>[0]>(
    "/api/v1/folders",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        parent_folder_id: parentFolderId,
        metadata,
        visibility,
        area_id: visibility === "area" ? areaId : null,
      }),
    },
  ).then(normalizeFolder);
}

export function listFolderDocuments(
  apiClient: MaybeClient,
  folderId: string,
  page = {},
) {
  return requireClient(apiClient)<PageDto<DocumentDto>>(
    `/api/v1/folders/${encodeURIComponent(folderId)}/documents?${pageParams(page)}`,
    {
      method: "GET",
    },
  ).then((payload) => normalizePage(payload, normalizeDocument));
}

export function moveDocumentToFolder(
  apiClient: MaybeClient,
  documentId: string,
  folderId: string | null = null,
) {
  return requireClient(apiClient)<{ success: boolean }>(
    `/api/v1/library/documents/${encodeURIComponent(documentId)}/folder`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder_id: folderId }),
    },
  );
}

export function listRecentDocuments(apiClient: MaybeClient, page = {}) {
  return requireClient(apiClient)<PageDto<DocumentDto>>(
    `/api/v1/library/recent?${pageParams(page)}`,
    {
      method: "GET",
    },
  ).then((payload) => normalizePage(payload, normalizeDocument));
}

export function listFavoriteDocuments(apiClient: MaybeClient, page = {}) {
  return requireClient(apiClient)<PageDto<DocumentDto>>(
    `/api/v1/library/favorites?${pageParams(page)}`,
    {
      method: "GET",
    },
  ).then((payload) => normalizePage(payload, normalizeDocument));
}

export function addFavoriteDocument(
  apiClient: MaybeClient,
  documentId: string,
) {
  return requireClient(apiClient)<{ count: number }>(
    `/api/v1/library/favorites/${encodeURIComponent(documentId)}`,
    {
      method: "POST",
    },
  );
}

export function removeFavoriteDocument(
  apiClient: MaybeClient,
  documentId: string,
) {
  return requireClient(apiClient)<{ count: number }>(
    `/api/v1/library/favorites/${encodeURIComponent(documentId)}`,
    {
      method: "DELETE",
    },
  );
}

export function getDocumentMarkers(
  apiClient: MaybeClient,
  documentIds: string[],
) {
  return requireClient(apiClient)<
    { document_id: string; is_favorite: boolean }[]
  >("/api/v1/library/markers", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ document_ids: documentIds }),
  }).then((items) => {
    if (!Array.isArray(items))
      throw new Error("Respuesta de marcadores incompatible.");
    return items.map((item) => ({
      documentId: item.document_id || "",
      isFavorite: item.is_favorite === true,
    }));
  });
}

export function listDocumentVersions(
  apiClient: MaybeClient,
  documentId: string,
) {
  return requireClient(apiClient)<DocumentVersionDto[]>(
    `/api/v1/documents/${encodeURIComponent(documentId)}/versions`,
    { method: "GET" },
  ).then((items) => (Array.isArray(items) ? items.map(normalizeVersion) : []));
}

export function createDocumentVersion(
  apiClient: MaybeClient,
  documentId: string,
  payload: {
    storagePath: string;
    contentSha256?: string | null;
    sizeBytes?: number;
    changeSummary?: string;
  },
) {
  return requireClient(apiClient)<DocumentVersionDto>(
    `/api/v1/documents/${encodeURIComponent(documentId)}/versions`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        storage_path: payload.storagePath,
        content_sha256: payload.contentSha256 ?? null,
        size_bytes: payload.sizeBytes ?? 0,
        change_summary: payload.changeSummary ?? "",
      }),
    },
  ).then(normalizeVersion);
}

export function compareDocumentVersions(
  apiClient: MaybeClient,
  documentId: string,
  payload: {
    fromVersion: number;
    toVersion: number;
    fromText?: string;
    toText?: string;
  },
) {
  return requireClient(apiClient)<DocumentVersionDiffDto>(
    `/api/v1/documents/${encodeURIComponent(documentId)}/versions/compare`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        from_version: payload.fromVersion,
        to_version: payload.toVersion,
        ...(payload.fromText !== undefined
          ? { from_text: payload.fromText }
          : {}),
        ...(payload.toText !== undefined ? { to_text: payload.toText } : {}),
      }),
    },
  ).then((diff) => ({
    documentId: diff.document_id || documentId,
    fromVersion: Number(diff.from_version ?? payload.fromVersion),
    toVersion: Number(diff.to_version ?? payload.toVersion),
    addedLines: Number(diff.added_lines ?? 0),
    removedLines: Number(diff.removed_lines ?? 0),
    unifiedDiff: diff.unified_diff || "",
    identical: diff.identical === true,
  }));
}

export function listTags(apiClient: MaybeClient) {
  return requireClient(apiClient)<TagDto[]>("/api/v1/tags", {
    method: "GET",
  }).then((items) => (Array.isArray(items) ? items.map(normalizeTag) : []));
}

export function createTag(
  apiClient: MaybeClient,
  payload: { name: string; color?: string },
) {
  return requireClient(apiClient)<TagDto>("/api/v1/tags", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: payload.name,
      color: payload.color || "slate",
    }),
  }).then(normalizeTag);
}

export function deleteTag(apiClient: MaybeClient, tagId: string) {
  return requireClient(apiClient)<{ deleted: boolean }>(
    `/api/v1/tags/${encodeURIComponent(tagId)}`,
    { method: "DELETE" },
  );
}

export function listDocumentTags(apiClient: MaybeClient, documentId: string) {
  return requireClient(apiClient)<TagDto[]>(
    `/api/v1/documents/${encodeURIComponent(documentId)}/tags`,
    { method: "GET" },
  ).then((items) => (Array.isArray(items) ? items.map(normalizeTag) : []));
}

export function attachTagToDocument(
  apiClient: MaybeClient,
  documentId: string,
  tagId: string,
) {
  return requireClient(apiClient)<{ success: boolean }>(
    `/api/v1/documents/${encodeURIComponent(documentId)}/tags`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tag_id: tagId }),
    },
  );
}

export function detachTagFromDocument(
  apiClient: MaybeClient,
  documentId: string,
  tagId: string,
) {
  return requireClient(apiClient)<{ deleted: boolean }>(
    `/api/v1/documents/${encodeURIComponent(documentId)}/tags/${encodeURIComponent(tagId)}`,
    { method: "DELETE" },
  );
}
