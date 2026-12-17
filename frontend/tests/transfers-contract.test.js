import assert from "node:assert/strict";
import test from "node:test";

import { createTransfer, listTransfers, updateTransfer } from "../src/features/transfers/api/transfers.api.ts";
import { transferFailureUpdate } from "../src/features/transfers/lib/failure-update.ts";
import { parseResponse } from "../src/shared/api/httpClient.ts";

test("failure preserves server progress and records conversation without reattaching revoked documents", () => {
  const payload = transferFailureUpdate(new Error("Error sintético"), { conversation_id: "session" });
  assert.deepEqual(payload, { status: "FAILED", metadata: { conversation_id: "session", error: "Error sintético" } });
  assert.equal(Object.hasOwn(payload, "progress"), false);
  assert.equal(Object.hasOwn(payload, "document_id"), false);
});

test("transfer state conflict keeps HTTP status and message for the consumer", async () => {
  await assert.rejects(parseResponse(Response.json({ detail: "Transfer state transition is not allowed." }, { status: 409 })), (error) => {
    assert.equal(error.status, 409);
    assert.equal(error.message, "Transfer state transition is not allowed.");
    return true;
  });
});

test("transfer metadata from upload and failure flows survives the API round trip", async () => {
  const requests = [];
  const apiClient = async (path, options) => {
    const payload = JSON.parse(options.body);
    requests.push({ path, payload });
    return { transfer_id: "synthetic", owner_user_id: "42", ...payload };
  };
  const metadata = { conversation_id: null, error: "Error sintético", nested: [1, true, "ñ"] };
  const created = await createTransfer(apiClient, {
    filename: "sintético.txt", direction: "UPLOAD", status: "RUNNING", progress: 15,
    size_bytes: 0, metadata,
  });
  assert.deepEqual(created.metadata, metadata);
  assert.equal(created.sizeBytes, 0);
  assert.equal(created.progress, 15);
  const updated = await updateTransfer(apiClient, "synthetic", {
    status: "FAILED", progress: 15, metadata: { conversation_id: "session", error: "Error sintético" },
  });
  assert.deepEqual(updated.metadata, { conversation_id: "session", error: "Error sintético" });
  assert.deepEqual(requests[0].payload.metadata, metadata);
  assert.equal(requests[1].path, "/api/v1/transfers/synthetic");
});

test("PATCH preserves explicit nulls and empty metadata and leaves omitted fields absent", async () => {
  const apiClient = async (_path, options) => {
    const payload = JSON.parse(options.body);
    assert.deepEqual(payload, { document_id: null, size_bytes: null, metadata: {} });
    assert.equal(Object.hasOwn(payload, "progress"), false);
    return { transfer_id: "synthetic", ...payload };
  };
  const result = await updateTransfer(apiClient, "synthetic", { document_id: null, size_bytes: null, metadata: {} });
  assert.equal(result.documentId, null);
  assert.equal(result.sizeBytes, null);
  assert.deepEqual(result.metadata, {});
});

test("list keeps metadata and rejected writes preserve the original API error", async () => {
  const page = await listTransfers(async () => ({ items: [{ transfer_id: "synthetic", metadata: { conversation_id: "session" }, size_bytes: 0 }], limit: 50, offset: 0, has_more: false }));
  assert.deepEqual(page.items[0].metadata, { conversation_id: "session" });
  assert.equal(page.items[0].sizeBytes, 0);
  const original = new Error("Invalid request value.");
  await assert.rejects(createTransfer(async () => { throw original; }, {}), (error) => error === original);
  await assert.rejects(updateTransfer(async () => { throw original; }, "synthetic", {}), (error) => error === original);
});

test("failure reasons stay within the metadata limit without splitting characters (TR-05)", () => {
  // 20 000 caracteres con un emoji en el corte: antes el PATCH FAILED superaba 16384 bytes y respondía 422.
  const message = "x".repeat(498) + "😀" + "y".repeat(20_000);
  const payload = transferFailureUpdate(new Error(message), { conversation_id: "session" });
  const reason = payload.metadata.error;
  assert.equal(Array.from(reason).length, 500);
  assert.ok(reason.endsWith("😀…"), "el corte conserva el par sustituto completo");
  assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(reason), "sin sustitutos huérfanos");
  assert.ok(Buffer.byteLength(JSON.stringify(payload.metadata), "utf8") < 16_384);
  assert.equal(payload.metadata.conversation_id, "session");
  assert.equal(transferFailureUpdate(new Error("corto")).metadata.error, "corto");
});
