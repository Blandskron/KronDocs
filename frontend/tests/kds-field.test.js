import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

async function withAdapters(run) {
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
    const { Field } = await server.ssrLoadModule(
      "/src/shared/ui/kds/Field.tsx",
    );
    const inputs = await server.ssrLoadModule(
      "/src/shared/ui/kds/TextInput.tsx",
    );
    await run({ Field, ...inputs });
  } finally {
    await server.close();
  }
}

const attr = (html, tag, name) =>
  html.match(new RegExp(`<${tag}[^>]* ${name}="([^"]*)"`))?.[1];

test("Field vincula etiqueta, ayuda y error con el control", async () => {
  await withAdapters(({ Field, TextInput }) => {
    const html = renderToStaticMarkup(
      createElement(
        Field,
        {
          label: "Correo",
          hint: "Usa el correo de tu espacio.",
          error: "Escribe un correo válido.",
          required: true,
        },
        createElement(TextInput, {
          id: "correo",
          type: "email",
          autoComplete: "email",
          "aria-describedby": "externo",
        }),
      ),
    );
    assert.match(html, /^<div class="k-field" data-invalid="true">/);
    assert.equal(attr(html, "label", "for"), "correo");
    assert.equal(attr(html, "input", "id"), "correo");
    assert.equal(attr(html, "input", "type"), "email");
    // React serializa autoComplete; los atributos HTML no distinguen mayúsculas.
    assert.match(html, /<input[^>]* autocomplete="email"/i);
    assert.equal(attr(html, "input", "aria-invalid"), "true");
    assert.match(html, /<input[^>]* required=""/);
    assert.equal(
      attr(html, "input", "aria-describedby"),
      "externo correo-hint correo-error",
    );
    assert.match(html, /<p id="correo-hint" data-field-hint="true">Usa el correo/);
    assert.match(html, /<p id="correo-error" data-field-error="true">Escribe/);
    assert.match(html, /<span data-field-required="true" aria-hidden="true">/);
  });
});

test("sin error no hay aria-invalid ni referencias vacías", async () => {
  await withAdapters(({ Field, TextInput, Textarea }) => {
    const plain = renderToStaticMarkup(
      createElement(
        Field,
        { label: "Nombre", error: "" },
        createElement(TextInput),
      ),
    );
    assert.doesNotMatch(
      plain,
      /aria-invalid|aria-describedby|data-invalid|<p /,
    );
    assert.doesNotMatch(plain, /required/);
    const id = attr(plain, "input", "id");
    assert.ok(id, plain);
    assert.equal(attr(plain, "label", "for"), id);
    assert.equal(attr(plain, "input", "type"), "text");

    const area = renderToStaticMarkup(
      createElement(
        Field,
        { label: "Notas", hint: "Opcional" },
        createElement(Textarea, { id: "notas", rows: 3 }),
      ),
    );
    assert.match(area, /<textarea[^>]* class="k-input"/);
    assert.equal(attr(area, "textarea", "aria-describedby"), "notas-hint");
  });
});
