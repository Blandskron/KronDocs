import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath, URL } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
import {
  describeBatchReason, describeBatchSelectionProblem, describeDocumentUploadProblem, DOCUMENT_ACCEPT,
} from "../src/features/documents/lib/upload-policy.ts";
import { runDocumentUpload } from "../src/features/transfers/document-transfer-flows.ts";

const MiB = 1024 * 1024;

test("EMB-12: uploads outside the ingest contract are refused before sending", () => {
  assert.equal(describeDocumentUploadProblem({ name: "Contrato.PDF", size: MiB }), null);
  assert.equal(describeDocumentUploadProblem({ name: "notas.markdown", size: 10 }), null);
  assert.match(describeDocumentUploadProblem({ name: "app.exe", size: 10 }), /no es un formato admitido/);
  assert.match(describeDocumentUploadProblem({ name: "sin-extension", size: 10 }), /no es un formato admitido/);
  assert.match(describeDocumentUploadProblem({ name: "vacio.txt", size: 0 }), /está vacío/);
  assert.match(describeDocumentUploadProblem({ name: "grande.pdf", size: 20 * MiB + 1 }), /20 MiB/);
  for (const extension of [".pdf", ".docx", ".xlsx", ".pptx", ".md", ".csv", ".png", ".jpg", ".tiff"])
    assert.ok(DOCUMENT_ACCEPT.split(",").includes(extension));
});

test("EMB-12: an invalid file never opens a transfer process", async () => {
  let calls = 0;
  const transfers = new Proxy({}, { get: () => () => { calls++; } });
  await assert.rejects(
    runDocumentUpload({ transfers, file: { name: "grande.pdf", size: 21 * MiB }, upload: () => assert.fail("sent"),
      poll: () => assert.fail("polled"), isProcessed: () => true }),
    /20 MiB/,
  );
  assert.equal(calls, 0);
});

test("EMB-13: batch selection mirrors the backend limits", () => {
  assert.match(describeBatchSelectionProblem([]), /Selecciona/);
  assert.equal(describeBatchSelectionProblem([{ name: "vault.zip", size: 25 * MiB }]), null);
  assert.match(describeBatchSelectionProblem([{ name: "vault.zip", size: 25 * MiB + 1 }]), /ZIP supera/);
  assert.match(describeBatchSelectionProblem([{ name: "a.zip", size: 1 }, { name: "b.md", size: 1 }]), /único archivo ZIP/);
  assert.match(describeBatchSelectionProblem(Array.from({ length: 101 }, (_, i) => ({ name: `${i}.md`, size: 1 }))), /100 notas/);
  assert.match(describeBatchSelectionProblem([{ name: "a.md", size: 13 * MiB }, { name: "b.md", size: 13 * MiB }]), /Divídelo/);
  assert.equal(describeBatchReason("FILE_TOO_LARGE"), "supera 5 MiB");
  assert.equal(describeBatchReason("EXTRACTION_FAILED"), "sin texto que indexar");
  assert.equal(describeBatchReason("NEW_CODE"), "no se pudo importar");
});

test("EMB-13: batch card explains permission, results and each rejected item", async () => {
  const server = await createServer({
    configFile: false,
    plugins: [react()],
    resolve: { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } },
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false },
    appType: "custom",
  });
  try {
    const module = await server.ssrLoadModule("/src/features/markdown-import/MarkdownBatchImportCard.tsx");
    const denied = renderToStaticMarkup(React.createElement(module.MarkdownBatchImportCard, { documentClient: null, canUpload: false }));
    assert.match(denied, /permiso «Subir documentos»/);
    assert.doesNotMatch(denied, /type="file"/);
    const allowed = renderToStaticMarkup(React.createElement(module.MarkdownBatchImportCard, { documentClient: null }));
    assert.match(allowed, /accept="\.zip,\.md,\.markdown,\.txt"/);
    const help = allowed.match(/<input[^>]*aria-describedby="([^"]+)"/)[1];
    assert.ok(allowed.includes(`id="${help}">Un ZIP de hasta 25 MiB`));
    assert.equal(
      module.describeBatchSummary({ batch_id: "b", created: 1, reused: 2, rejected: 1, failed: 1, items: [] }),
      "1 documento importado · 2 ya existían · 1 rechazado · 1 sin indexar",
    );
    assert.equal(
      module.describeBatchSummary({ batch_id: "b", created: 0, reused: 0, rejected: 0, items: [] }),
      "0 documentos importados · 0 ya existían",
    );
  } finally {
    await server.close();
  }
});
