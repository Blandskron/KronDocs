import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import {
  KdsCheckbox,
  KdsRadio,
  KdsSelect,
  KdsSwitch,
} from "@/shared/ui/kds/index";

test("los controles base fijan tipo, rol y clase de KDS", () => {
  const select = renderToStaticMarkup(
    createElement(
      KdsSelect,
      { "aria-label": "Visibilidad", defaultValue: "b" },
      createElement("option", { value: "a" }, "A"),
      createElement("option", { value: "b" }, "B"),
    ),
  );
  assert.match(select, /^<select aria-label="Visibilidad" class="k-input">/);
  assert.match(select, /<option value="b" selected="">B<\/option>/);

  const box = renderToStaticMarkup(
    createElement(KdsCheckbox, { type: "radio", role: "button", name: "x" }),
  );
  assert.match(box, /type="checkbox"/);
  assert.doesNotMatch(box, /role=|data-switch/);
  assert.match(box, /class="k-check"/);

  assert.match(renderToStaticMarkup(createElement(KdsRadio)), /type="radio"/);

  const toggle = renderToStaticMarkup(
    createElement(KdsSwitch, { defaultChecked: true }),
  );
  for (const attr of [
    'type="checkbox"',
    'role="switch"',
    'data-switch=""',
    'checked=""',
  ])
    assert.ok(toggle.includes(attr), toggle);
});

test("Checkbox, Switch y RadioGroup etiquetan y agrupan los controles", async () => {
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
    const { Checkbox, Switch, RadioGroup } = await server.ssrLoadModule(
      "/src/shared/ui/kds/Checkbox.tsx",
    );
    const box = renderToStaticMarkup(
      createElement(Checkbox, {
        label: "Favorito",
        name: "fav",
        required: true,
      }),
    );
    assert.match(
      box,
      /^<label class="k-choice"><input [^>]*\/><span>Favorito<\/span><\/label>$/,
    );
    for (const attr of [
      'name="fav"',
      'required=""',
      'type="checkbox"',
      'class="k-check"',
    ])
      assert.ok(box.includes(attr), box);
    assert.match(
      renderToStaticMarkup(createElement(Switch, { label: "Avisos" })),
      /<label class="k-choice"><input type="checkbox" role="switch" data-switch="" class="k-check"\/><span>Avisos<\/span>/,
    );

    const group = renderToStaticMarkup(
      createElement(RadioGroup, {
        legend: "Proveedor",
        name: "provider",
        value: "ollama",
        onChange() {},
        options: [
          { value: "groq", label: "Groq" },
          { value: "ollama", label: "Ollama" },
          { value: "otro", label: "Otro", disabled: true },
        ],
      }),
    );
    assert.match(
      group,
      /^<fieldset class="k-choice-group"><legend>Proveedor<\/legend>/,
    );
    assert.equal(group.match(/name="provider"/g).length, 3);
    assert.match(group, /<input [^>]*checked=""[^>]*value="ollama"/);
    assert.doesNotMatch(group, /<input [^>]*checked=""[^>]*value="groq"/);
    assert.match(group, /<input disabled=""[^>]*value="otro"/);

    const generated = renderToStaticMarkup(
      createElement(RadioGroup, {
        legend: "Tema",
        value: "a",
        onChange() {},
        options: [
          { value: "a", label: "A" },
          { value: "b", label: "B" },
        ],
      }),
    );
    const names = [...generated.matchAll(/name="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(names.length, 2);
    assert.equal(names[0], names[1]);
  } finally {
    await server.close();
  }
});
