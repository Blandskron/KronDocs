import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

async function loadButtons() {
  const server = await createServer({
    configFile: false,
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom",
    resolve: {
      alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
    },
  });
  const shared = await server.ssrLoadModule(
    "/src/shared/components/Button/Button.tsx",
  );
  const icon = await server.ssrLoadModule(
    "/src/shared/components/IconButton/IconButton.tsx",
  );
  return { server, Button: shared.Button, IconButton: icon.IconButton };
}

test("Button conserva su API sobre .k-button", async () => {
  const { server, Button } = await loadButtons();
  try {
    const render = (props, text = "Guardar") =>
      renderToStaticMarkup(createElement(Button, props, text));

    assert.equal(
      render({}),
      '<button type="button" class="k-button" data-variant="secondary">Guardar</button>',
    );
    for (const [variant, kds] of [
      ["primary", "primary"],
      ["secondary", "secondary"],
      ["ghost", "quiet"],
      ["danger", "danger"],
    ])
      assert.match(
        render({ variant }),
        new RegExp(`data-variant="${kds}"`),
        variant,
      );

    const submit = render({
      type: "submit",
      className: "login-button",
      variant: "primary",
      "aria-describedby": "ayuda",
    });
    for (const attr of [
      'type="submit"',
      'class="k-button login-button"',
      'aria-describedby="ayuda"',
    ])
      assert.ok(submit.includes(attr), submit);
    assert.doesNotMatch(submit, /ui-button|variant="primary" variant|busy=/);
  } finally {
    await server.close();
  }
});

test("busy desactiva y anuncia la acción en curso", async () => {
  const { server, Button } = await loadButtons();
  try {
    const busy = renderToStaticMarkup(
      createElement(Button, { busy: true }, "Creando…"),
    );
    assert.match(busy, /aria-busy="true"/);
    assert.match(busy, /disabled=""/);

    const idle = renderToStaticMarkup(createElement(Button, null, "Crear"));
    assert.doesNotMatch(idle, /aria-busy|disabled/);

    const disabled = renderToStaticMarkup(
      createElement(Button, { disabled: true }, "Crear"),
    );
    assert.match(disabled, /disabled=""/);
    assert.doesNotMatch(disabled, /aria-busy/);
  } finally {
    await server.close();
  }
});

test("IconButton es cuadrado, con nombre accesible y referencia DOM", async () => {
  const { server, IconButton } = await loadButtons();
  try {
    const html = renderToStaticMarkup(
      createElement(
        IconButton,
        { "aria-label": "Abrir navegación", "aria-expanded": false },
        createElement("svg", { "aria-hidden": "true" }),
      ),
    );
    for (const attr of [
      'type="button"',
      'class="k-button"',
      'data-variant="secondary"',
      'data-shape="square"',
      'aria-label="Abrir navegación"',
      'aria-expanded="false"',
    ])
      assert.ok(html.includes(attr), html);
    assert.doesNotMatch(html, /icon-button/);

    assert.match(
      renderToStaticMarkup(
        createElement(IconButton, {
          variant: "danger",
          "aria-labelledby": "titulo",
        }),
      ),
      /data-variant="danger".*data-shape="square"|data-shape="square".*data-variant="danger"/,
    );

    // forwardRef conserva la referencia al <button> para gestionar el foco.
    assert.equal(IconButton.$$typeof, Symbol.for("react.forward_ref"));
  } finally {
    await server.close();
  }
});
