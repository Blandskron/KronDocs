import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FileText } from "lucide-react";
import { createServer } from "vite";

async function loadModules() {
  const server = await createServer({
    configFile: false,
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom",
    resolve: {
      alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
    },
  });
  const emptyMod = await server.ssrLoadModule("/src/shared/ui/EmptyState.tsx");
  const pageStateMod = await server.ssrLoadModule(
    "/src/shared/components/PageState.tsx",
  );
  return { server, ...emptyMod, ...pageStateMod };
}

test("EmptyState renderiza título, descripción, icono decorativo y acciones", async () => {
  const { server, EmptyState } = await loadModules();
  try {
    const minimal = renderToStaticMarkup(
      createElement(EmptyState, { title: "Aún no hay documentos" }),
    );
    assert.match(minimal, /^<section class="kd-empty-state">/);
    assert.match(
      minimal,
      /<h2 class="kd-empty-state__title">Aún no hay documentos<\/h2>/,
    );
    assert.doesNotMatch(minimal, /kd-empty-state__description/);
    assert.doesNotMatch(minimal, /kd-empty-state__actions/);

    const full = renderToStaticMarkup(
      createElement(EmptyState, {
        title: "Sin documentos en esta carpeta",
        description: "Sube un PDF, DOCX o Markdown para empezar.",
        icon: FileText,
        as: "div",
        headingLevel: "h3",
        compact: true,
        className: "custom-empty",
        action: createElement("button", { type: "button" }, "Subir documento"),
        secondaryAction: createElement(
          "button",
          { type: "button" },
          "Importar ZIP",
        ),
      }),
    );
    assert.match(
      full,
      /^<div class="kd-empty-state custom-empty" data-compact="true">/,
    );
    assert.match(full, /class="kd-empty-state__icon" aria-hidden="true"/);
    assert.match(
      full,
      /<h3 class="kd-empty-state__title">Sin documentos en esta carpeta<\/h3>/,
    );
    assert.match(
      full,
      /<p class="kd-empty-state__description">Sube un PDF, DOCX o Markdown para empezar\.<\/p>/,
    );
    assert.match(full, /Subir documento/);
    assert.match(full, /Importar ZIP/);
  } finally {
    await server.close();
  }
});

test("PageState usa EmptyState en modo empty y conserva loading y alert", async () => {
  const { server, PageState } = await loadModules();
  try {
    const emptyHtml = renderToStaticMarkup(
      createElement(PageState, {
        empty: true,
        title: "Sin resultados",
        description: "Prueba con otros términos de búsqueda.",
        icon: FileText,
        action: createElement("button", { type: "button" }, "Limpiar filtros"),
      }),
    );
    assert.match(emptyHtml, /^<main class="page-state" id="main-content"/);
    assert.match(emptyHtml, /class="kd-empty-state"/);
    assert.match(
      emptyHtml,
      /<h1 class="kd-empty-state__title">Sin resultados<\/h1>/,
    );
    assert.match(emptyHtml, /Limpiar filtros/);

    const loadingHtml = renderToStaticMarkup(
      createElement(PageState, { title: "Cargando…", loading: true }),
    );
    assert.match(loadingHtml, /role="status"/);

    const errorHtml = renderToStaticMarkup(
      createElement(PageState, {
        title: "Error de carga",
        retry: () => {},
      }),
    );
    assert.match(errorHtml, /role="alert"/);
    assert.match(errorHtml, /Volver a cargar/);
  } finally {
    await server.close();
  }
});
