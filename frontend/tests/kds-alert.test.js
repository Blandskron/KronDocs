import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

test("InlineAlert usa role=status salvo urgencia explícita", async () => {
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
    const { InlineAlert } = await server.ssrLoadModule(
      "/src/shared/ui/kds/Alert.tsx",
    );
    assert.equal(
      renderToStaticMarkup(createElement(InlineAlert, null, "Guardado")),
      '<div role="status" data-status="info" class="k-alert"><div class="alert-body">Guardado</div></div>',
    );
    assert.equal(
      renderToStaticMarkup(
        createElement(
          InlineAlert,
          {
            status: "error",
            urgent: true,
            title: "Sesión caducada",
            action: createElement("button", null, "Reintentar"),
            className: "extra",
          },
          "Vuelve a iniciar sesión.",
        ),
      ),
      '<div role="alert" data-status="error" class="k-alert extra"><div class="alert-body"><strong class="alert-title">Sesión caducada</strong>Vuelve a iniciar sesión.</div><div class="alert-action"><button>Reintentar</button></div></div>',
    );
    // El rol no se puede sobrescribir por props: lo decide `urgent`.
    assert.match(
      renderToStaticMarkup(
        createElement(InlineAlert, { role: "alert", status: "warning" }, "x"),
      ),
      /^<div role="status" data-status="warning"/,
    );
  } finally {
    await server.close();
  }
});

test("widgets/ y shared/ no usan role=alert fuera de InlineAlert", () => {
  const root = fileURLToPath(new URL("../src/", import.meta.url));
  const offenders = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (
        path.endsWith(".tsx") &&
        /role=\{?["'`]?alert|role=\{[^}]*"alert"/.test(
          readFileSync(path, "utf8"),
        )
      )
        offenders.push(path);
    }
  };
  for (const scope of ["widgets", "shared/components", "shared/layouts"])
    walk(join(root, scope));
  // PageState anuncia con role="alert" que la página entera no cargó: es un
  // bloqueo real. Migra a ErrorState en KDS-E02-C13-T001 y KDS-E02-C15-T001.
  assert.deepEqual(
    offenders.map((path) => path.replaceAll("\\", "/").split("/src/")[1]),
    ["shared/components/PageState.tsx"],
  );
});
