import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  KdsButton,
  KdsTextInput,
  KdsTextarea,
  KdsTable,
} from "@/shared/ui/kds/index";

test("el botón conserva semántica y evita envíos implícitos", () => {
  const html = renderToStaticMarkup(createElement(KdsButton, null, "Cerrar"));
  assert.match(
    html,
    /^<button type="button" class="k-button" data-variant="primary">Cerrar<\/button>$/,
  );
});

for (const variant of ["secondary", "quiet"]) {
  test(`el adaptador conserva atributos nativos y ARIA en ${variant}`, () => {
    const html = renderToStaticMarkup(
      createElement(KdsButton, {
        variant,
        type: "submit",
        className: "toolbar-action",
        disabled: true,
        "aria-label": "Guardar",
        "aria-describedby": "ayuda",
        "data-variant": "invalid",
      }),
    );
    for (const attr of [
      'type="submit"',
      'class="k-button toolbar-action"',
      'disabled=""',
      'aria-label="Guardar"',
      'aria-describedby="ayuda"',
      `data-variant="${variant}"`,
    ])
      assert.ok(html.includes(attr), html);
    assert.doesNotMatch(html, / variant=/);
  });
}

test("el filtro conserva atributos de texto y su nombre accesible", () => {
  const html = renderToStaticMarkup(
    createElement(KdsTextInput, {
      className: "filter",
      "aria-label": "Acción",
      defaultValue: "demo",
    }),
  );
  for (const attr of [
    'class="k-input filter"',
    'type="text"',
    'aria-label="Acción"',
    'value="demo"',
  ])
    assert.ok(html.includes(attr), html);
});

test("el campo de texto acepta tipos de una línea y el área de texto", () => {
  const email = renderToStaticMarkup(
    createElement(KdsTextInput, { type: "email", autoComplete: "email" }),
  );
  assert.match(email, /type="email"/);
  assert.match(email, /autocomplete="email"/i);
  const area = renderToStaticMarkup(
    createElement(KdsTextarea, { "aria-invalid": true, rows: 4 }),
  );
  assert.match(area, /^<textarea/);
  assert.match(area, /class="k-input"/);
  assert.match(area, /aria-invalid="true"/);
});

test("la tabla conserva semántica, nombre y contenido", () => {
  const html = renderToStaticMarkup(
    createElement(
      KdsTable,
      { "aria-label": "Eventos" },
      createElement("caption", null, "Auditoría"),
    ),
  );
  assert.match(html, /^<table .*class="k-table"/);
  assert.match(html, /aria-label="Eventos"/);
  assert.ok(html.includes("<caption>Auditoría</caption>"));
});
