import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import { fileURLToPath } from "node:url";
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { createServer } from "vite";

let server;
const load = (path) => server.ssrLoadModule(path);

before(async () => {
  server = await createServer({
    configFile: false,
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom",
    resolve: {
      alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
    },
  });
});

after(() => server.close());

test("Spinner es decorativo salvo que reciba un nombre", async () => {
  const { Spinner, Skeleton } = await load("/src/shared/ui/kds/Loading.tsx");
  assert.equal(
    render(h(Spinner)),
    '<span class="k-spinner" data-size="default" aria-hidden="true"></span>',
  );
  const named = render(h(Spinner, { label: "Cargando", size: "large" }));
  assert.match(named, /role="img" aria-label="Cargando"/);
  assert.doesNotMatch(named, /aria-hidden/);
  const skeleton = render(h(Skeleton, { lines: 3 }));
  assert.match(skeleton, /^<span class="kd-skeleton" aria-hidden="true">/);
  assert.equal(skeleton.match(/class="k-skeleton"/g).length, 3);
});

test("PageState anuncia la carga con texto y un Spinner decorativo", async () => {
  const { PageState } = await load("/src/shared/components/PageState.tsx");
  const html = render(h(PageState, { title: "Cargando…", loading: true }));
  assert.match(html, /<div role="status"><span class="k-spinner"/);
  assert.match(html, /<h1>Cargando…<\/h1>/);
});

test("Progress limita el valor y es indeterminado sin un número válido", async () => {
  const { Progress } = await load("/src/shared/ui/kds/Progress.tsx");
  const bar = (value) => render(h(Progress, { label: "Carga", value }));
  assert.match(bar(40), /aria-label="Carga" max="100" value="40"/);
  assert.match(bar(140), /value="100"/);
  assert.match(bar(-5), /value="0"/);
  for (const value of [undefined, null, Number.NaN])
    assert.doesNotMatch(bar(value), /value=/);
});

test("Pagination oculta los botones con una sola página", async () => {
  const { Pagination } = await load("/src/shared/ui/kds/Pagination.tsx");
  const base = {
    label: "Paginación",
    status: "1–2 de 2",
    onPrevious() {},
    onNext() {},
  };
  const single = render(
    h(Pagination, { ...base, hasPrevious: false, hasNext: false }),
  );
  assert.match(single, /<nav class="k-nav kd-pagination" aria-label/);
  assert.doesNotMatch(single, /<button/);
  const first = render(
    h(Pagination, { ...base, hasPrevious: false, hasNext: true }),
  );
  assert.match(first, /aria-disabled="true"[^>]*>Página anterior/);
  assert.match(first, /aria-disabled="false"[^>]*>Página siguiente/);
  const busy = render(
    h(Pagination, { ...base, hasPrevious: true, hasNext: true, busy: true }),
  );
  assert.equal(busy.match(/aria-disabled="true"/g).length, 2);
});

test("LibraryPagination distingue carga, más resultados y error", async () => {
  const { LibraryPagination } = await load(
    "/src/features/document-library/ui/LibraryPagination.tsx",
  );
  const list = (page, label) =>
    render(
      h(LibraryPagination, {
        label,
        onLoadMore() {},
        page: { items: [1], hasMore: false, loading: false, error: "", ...page },
      }),
    );
  assert.match(list({}, "carpetas cargadas"), /1 carpetas cargadas/);
  assert.doesNotMatch(list({}), /<button/);
  assert.match(list({ hasMore: true }), />Cargar más</);
  assert.match(
    list({ hasMore: true, loading: true }),
    /Cargando…[\s\S]*aria-disabled="true"/,
  );
  const failed = list({ error: "Sin conexión" });
  assert.match(failed, />Reintentar</);
  assert.match(failed, /role="alert"[\s\S]*Sin conexión/);
});

test("FormSection y Tooltip vinculan sus textos", async () => {
  const { FormSection } = await load("/src/shared/ui/kds/FormSection.tsx");
  const { Tooltip } = await load("/src/shared/ui/Tooltip.tsx");
  const section = render(
    h(FormSection, { title: "Contacto", description: "Ayuda" }, "campos"),
  );
  const title = section.match(/aria-labelledby="([^"]+)"/)[1];
  const description = section.match(/aria-describedby="([^"]+)"/)[1];
  assert.ok(section.includes(`<h2 id="${title}">Contacto</h2>`));
  assert.ok(section.includes(`<p id="${description}">Ayuda</p>`));

  const tooltip = render(
    h(
      Tooltip,
      { content: "Más datos" },
      h("button", { "aria-describedby": "previo" }, "Ver"),
    ),
  );
  const [, id] = tooltip.match(/aria-describedby="previo ([^"]+)"/);
  assert.ok(tooltip.includes(`<span id="${id}" role="tooltip"`));
  assert.match(tooltip, /hidden=""[^>]*>Más datos/);
});

test("ToastProvider monta la región vacía y useToast exige el proveedor", async () => {
  const { ToastProvider, useToast } = await load("/src/shared/ui/Toast.tsx");
  const html = render(h(ToastProvider, null, "app"));
  assert.match(html, /^app<div class="kd-toast-region" role="status"/);
  const Orphan = () => (useToast(), null);
  assert.throws(() => render(h(Orphan)), /ToastProvider/);
});
