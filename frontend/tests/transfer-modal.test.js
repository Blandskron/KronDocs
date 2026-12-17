import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath, URL } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";

test("transfer modal renders more than six rows, zero bytes and pagination controls", async () => {
  const server = await createServer({
    configFile: false,
    plugins: [react()],
    resolve: {
      alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
    },
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false },
    appType: "custom",
  });
  try {
    const { TransferModal } = await server.ssrLoadModule("/src/shared/components/TransferModal/TransferModal.tsx");
    const html = renderToStaticMarkup(React.createElement(TransferModal, { isOpen: true, hasMore: true,
      transfers: Array.from({ length: 12 }, (_, index) => ({ transferId: String(index), filename: `synthetic-${index}.txt`, sizeBytes: 0, status: "RUNNING", progress: 65 })) }));
    assert.match(html, /synthetic-11.txt/); assert.match(html, /12 procesos cargados/);
    assert.match(html, /0 B/); assert.match(html, /Cargar más procesos/);
    // El alcance de la limpieza se explica en su confirmación (TR-06); con más páginas sigue disponible.
    assert.doesNotMatch(html, /<button[^>]*disabled=""[^>]*>[^<]*Limpiar procesos terminados/);
    const onlyActive = renderToStaticMarkup(React.createElement(TransferModal, { isOpen: true, transfers: [{ transferId: "x", filename: "x.txt", sizeBytes: 1, status: "RUNNING", progress: 15 }] }));
    assert.match(onlyActive, /<button[^>]*disabled=""[^>]*>Limpiar procesos terminados/);
    const done = renderToStaticMarkup(React.createElement(TransferModal, { isOpen: true, notice: "Se eliminaron 3 procesos terminados." }));
    assert.match(done, /data-status="success"[\s\S]*Se eliminaron 3 procesos terminados/);
    // TR-07: un fallo no se presenta como historial vacío y la carga se anuncia.
    const failed = renderToStaticMarkup(React.createElement(TransferModal, { isOpen: true, error: "Servicio no disponible", transfers: [] }));
    assert.doesNotMatch(failed, /No hay cargas o descargas recientes/); assert.match(failed, /Servicio no disponible/);
    const loading = renderToStaticMarkup(React.createElement(TransferModal, { isOpen: true, isLoading: true }));
    assert.match(loading, /role="status"[^>]*>Cargando procesos/); assert.doesNotMatch(loading, /No hay cargas/);
    const rows = renderToStaticMarkup(React.createElement(TransferModal, { isOpen: true, transfers: [
      { transferId: "a", filename: "a.txt", sizeBytes: 512, status: "PENDING", progress: 15, direction: "UPLOAD", createdAt: "2026-12-17T10:00:00Z", metadata: {} },
      { transferId: "b", filename: "b.txt", sizeBytes: null, status: "FAILED", progress: 40, direction: "DOWNLOAD", createdAt: "", metadata: { error: "Sin conexión sintética" } },
    ] }));
    assert.match(rows, /512 B/); assert.match(rows, /<time[^>]*dateTime="2026-12-17T10:00:00Z"/i);
    assert.match(rows, /role="progressbar"/); assert.match(rows, /aria-valuenow="15"/); assert.match(rows, /aria-label="Progreso de a.txt"/);
    assert.equal((rows.match(/role="progressbar"/g) || []).length, 1, "los terminales no muestran barra");
    assert.match(rows, /data-status="error"[^>]*>[\s\S]*?Fallido/); assert.match(rows, /Sin conexión sintética/); assert.match(rows, /Descarga/);
    const { TransferWarning } = await server.ssrLoadModule("/src/shared/components/TransferModal/TransferWarning.tsx");
    const warning = renderToStaticMarkup(React.createElement(TransferWarning, { warning: "No se pudo actualizar el historial" }));
    assert.match(warning, /role="status"/); assert.match(warning, /Cerrar aviso/); assert.doesNotMatch(warning, /Ver historial/);
    const linked = renderToStaticMarkup(React.createElement(TransferWarning, { warning: "Aviso", onDismiss() {}, onOpenHistory() {} }));
    assert.match(linked, /Ver historial/);
  } finally { await server.close(); }
});
