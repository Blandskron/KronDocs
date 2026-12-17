import assert from "node:assert/strict";
import test from "node:test";
import {
  attachTagToDocument,
  compareDocumentVersions,
  createDocumentVersion,
  createFolder,
  createTag,
  deleteTag,
  detachTagFromDocument,
  listDocumentTags,
  listDocumentVersions,
  listTags,
} from "../src/features/document-library/api/document-library.api.ts";

test("library API adapters support folder visibility, versions, diffs, and tags (EVO-014)", async () => {
  const calls = [];
  const client = async (path, options = {}) => {
    calls.push({
      path,
      method: options.method,
      body: options.body ? JSON.parse(options.body) : null,
    });
    if (path === "/api/v1/folders" && options.method === "POST") {
      return {
        folder_id: "f1",
        name: "Legal",
        visibility: "area",
        area_id: "area-1",
        metadata: {},
      };
    }
    if (
      path === "/api/v1/documents/doc-1/versions" &&
      options.method === "POST"
    ) {
      return {
        version_id: "v2",
        document_id: "doc-1",
        version_number: 2,
        storage_path: "a/v2.pdf",
        size_bytes: 50,
        change_summary: "rev2",
      };
    }
    if (
      path === "/api/v1/documents/doc-1/versions" &&
      options.method === "GET"
    ) {
      return [
        {
          version_id: "v2",
          document_id: "doc-1",
          version_number: 2,
          storage_path: "a/v2.pdf",
          size_bytes: 50,
        },
      ];
    }
    if (path === "/api/v1/documents/doc-1/versions/compare") {
      return {
        document_id: "doc-1",
        from_version: 1,
        to_version: 2,
        added_lines: 1,
        removed_lines: 0,
        unified_diff: "+new",
        identical: false,
      };
    }
    if (path === "/api/v1/tags" && options.method === "POST") {
      return {
        tag_id: "t1",
        tenant_id: "ten-1",
        name: "Urgente",
        color: "rose",
      };
    }
    if (path === "/api/v1/tags" && options.method === "GET") {
      return [
        { tag_id: "t1", tenant_id: "ten-1", name: "Urgente", color: "rose" },
      ];
    }
    if (path === "/api/v1/documents/doc-1/tags" && options.method === "POST") {
      return { success: true };
    }
    if (path === "/api/v1/documents/doc-1/tags" && options.method === "GET") {
      return [
        { tag_id: "t1", tenant_id: "ten-1", name: "Urgente", color: "rose" },
      ];
    }
    if (
      path === "/api/v1/documents/doc-1/tags/t1" &&
      options.method === "DELETE"
    ) {
      return { deleted: true };
    }
    if (path === "/api/v1/tags/t1" && options.method === "DELETE") {
      return { deleted: true };
    }
    throw new Error(`Unexpected request: ${options.method} ${path}`);
  };

  const folder = await createFolder(client, {
    name: "Legal",
    visibility: "area",
    areaId: "area-1",
  });
  assert.equal(folder.visibility, "area");
  assert.equal(folder.areaId, "area-1");

  const ver = await createDocumentVersion(client, "doc-1", {
    storagePath: "a/v2.pdf",
    sizeBytes: 50,
    changeSummary: "rev2",
  });
  assert.equal(ver.versionNumber, 2);
  const versions = await listDocumentVersions(client, "doc-1");
  assert.equal(versions.length, 1);

  const diff = await compareDocumentVersions(client, "doc-1", {
    fromVersion: 1,
    toVersion: 2,
  });
  assert.equal(diff.addedLines, 1);
  assert.equal(diff.identical, false);

  const tag = await createTag(client, { name: "Urgente", color: "rose" });
  assert.equal(tag.tagId, "t1");
  assert.equal((await listTags(client)).length, 1);
  assert.equal(
    (await attachTagToDocument(client, "doc-1", "t1")).success,
    true,
  );
  assert.equal((await listDocumentTags(client, "doc-1")).length, 1);
  assert.equal(
    (await detachTagFromDocument(client, "doc-1", "t1")).deleted,
    true,
  );
  assert.equal((await deleteTag(client, "t1")).deleted, true);
  assert.equal(calls.length, 10);
});

test("library rejects incompatible version and tag lists", async () => {
  const invalid = async () => ({});
  await assert.rejects(listDocumentVersions(invalid, "d"), /incompatible/);
  await assert.rejects(listTags(invalid), /incompatible/);
  await assert.rejects(listDocumentTags(invalid, "d"), /incompatible/);
});
