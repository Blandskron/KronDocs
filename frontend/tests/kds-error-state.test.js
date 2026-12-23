import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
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
  const errorMod = await server.ssrLoadModule("/src/shared/ui/ErrorState.tsx");
  const pageStateMod = await server.ssrLoadModule(
    "/src/shared/components/PageState.tsx",
  );
  return { server, ...errorMod, ...pageStateMod };
}

test("ErrorState expone role=alert, encabezado semántico y reintento sin detalles técnicos", async () => {
  const { server, ErrorState } = await loadModules();
  try {
    const basic = renderToStaticMarkup(
      createElement(ErrorState, {
        title: "No pudimos cargar el contenido",
        description: "Inténtalo de nuevo en unos momentos.",
        onRetry: () => {},
      }),
    );
    assert.match(basic, /^<section role="alert" class="kd-error-state">/);
    assert.match(basic, /class="kd-error-state__icon" aria-hidden="true"/);
    assert.match(
      basic,
      /<h2 class="kd-error-state__title">No pudimos cargar el contenido<\/h2>/,
    );
    assert.match(
      basic,
      /<p class="kd-error-state__description">Inténtalo de nuevo en unos momentos\.<\/p>/,
    );
    assert.match(basic, /Volver a cargar/);

    const custom = renderToStaticMarkup(
      createElement(ErrorState, {
        as: "div",
        headingLevel: "h3",
        compact: true,
        title: "Error temporal",
        onRetry: () => {},
        retryLabel: "Reintentar ahora",
        role: "status",
      }),
    );
    assert.match(
      custom,
      /^<div role="alert" class="kd-error-state" data-compact="true">/,
    );
    assert.match(custom, /<h3 class="kd-error-state__title">Error temporal<\/h3>/);
    assert.match(custom, /Reintentar ahora/);
  } finally {
    await server.close();
  }
});

test("PageState delega su estado de error en ErrorState", async () => {
  const { server, PageState } = await loadModules();
  try {
    const html = renderToStaticMarkup(
      createElement(PageState, {
        title: "No pudimos mostrar esta página",
        description: "Vuelve a cargar para recuperar la aplicación.",
        retry: () => {},
      }),
    );
    assert.match(html, /^<main class="page-state" id="main-content"/);
    assert.match(html, /role="alert" class="kd-error-state"/);
    assert.match(
      html,
      /<h1 class="kd-error-state__title">No pudimos mostrar esta página<\/h1>/,
    );
    assert.match(html, /Volver a cargar/);
  } finally {
    await server.close();
  }
});
