import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

async function loadDataTable() {
  const server = await createServer({
    configFile: false,
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom",
    resolve: {
      alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
    },
  });
  try {
    return (await server.ssrLoadModule("/src/shared/ui/kds/Table.tsx"))
      .DataTable;
  } finally {
    await server.close();
  }
}

const DataTable = await loadDataTable();

const dataTableProps = {
  caption: "Eventos",
  columns: [
    { id: "a", header: "Acción", cell: (row) => row.action },
    {
      id: "b",
      header: "Detalle",
      className: "detalle",
      cell: (row) => row.detail,
    },
  ],
  rows: [{ id: "1", action: "login", detail: "ok" }],
  rowKey: (row) => row.id,
};

test("DataTable genera caption, encabezados y etiquetas de celda", () => {
  const html = renderToStaticMarkup(
    createElement(DataTable, { ...dataTableProps, hideCaption: true }),
  );
  assert.match(html, /^<div class="k-data-table" data-layout="scroll"/);
  assert.match(html, /<caption id="[^"]+" data-hidden="">Eventos<\/caption>/);
  assert.ok(html.includes('<th scope="col">Acción</th>'));
  assert.ok(html.includes('<th scope="col" class="detalle">Detalle</th>'));
  assert.ok(html.includes('<td class="detalle" data-label="Detalle">ok</td>'));
  assert.doesNotMatch(html, /role="(table|row|cell)"/);
  const regionLabel = html.match(/aria-labelledby="([^"]+)"/)?.[1];
  assert.ok(html.includes(`<caption id="${regionLabel}"`));
  assert.match(html, /role="region"[^>]*tabindex="0"/);
});

test("DataTable apilada declara los roles de tabla", () => {
  const html = renderToStaticMarkup(
    createElement(DataTable, { ...dataTableProps, layout: "stack" }),
  );
  for (const role of ["table", "rowgroup", "row", "columnheader", "cell"])
    assert.ok(html.includes(`role="${role}"`), role);
  assert.doesNotMatch(html, /data-hidden/);
});
