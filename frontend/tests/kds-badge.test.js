import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { KdsBadge } from "@/shared/ui/kds/index";

test("KdsBadge fija la clase y el estado de KDS", () => {
  assert.equal(
    renderToStaticMarkup(createElement(KdsBadge, null, "Borrador")),
    '<span class="k-badge">Borrador</span>',
  );
  assert.equal(
    renderToStaticMarkup(
      createElement(KdsBadge, { status: "error", title: "x" }, "Fallido"),
    ),
    '<span title="x" data-status="error" class="k-badge">Fallido</span>',
  );
});

test("Badge traduce las variantes y oculta el icono", async () => {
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
    const { Badge } = await server.ssrLoadModule(
      "/src/shared/components/Badge/Badge.tsx",
    );
    const render = (props) =>
      renderToStaticMarkup(createElement(Badge, props, "Estado"));
    assert.equal(
      render({}),
      '<span class="k-badge"><span>Estado</span></span>',
    );
    const expected = {
      accent: "accent",
      success: "success",
      warning: "warning",
      danger: "error",
      info: "info",
      ai: "ai",
      verified: "verified",
      pending: "pending",
    };
    for (const [variant, status] of Object.entries(expected))
      assert.match(
        render({ variant }),
        new RegExp(`data-status="${status}" class="k-badge"`),
      );
    assert.equal(
      render({ variant: "ai", icon: createElement("svg"), className: "extra" }),
      '<span data-status="ai" class="k-badge extra"><span class="badge-icon" aria-hidden="true"><svg></svg></span><span>Estado</span></span>',
    );
  } finally {
    await server.close();
  }
});
