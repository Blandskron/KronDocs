import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../src/", import.meta.url));

// KDS-E02-C02-T002: <button> nativos que siguen fuera de Button/IconButton.
// Cada entrada nombra el patrón y la tarea que lo migra a su componente KDS.
const allowed = {
  "widgets/ChatMessages/ChatMessages.tsx": {
    count: 3,
    reason: "Tarjetas de sugerencia del chat (patrón Card, KDS-E06)",
  },
  "widgets/Sidebar/Sidebar.tsx": {
    count: 4,
    reason:
      "Búsqueda, navegación e historial (k-nav, KDS-E04-C03) y disparador del menú de cuenta",
  },
};

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* files(path);
    else if (path.endsWith(".tsx")) yield path;
  }
}

test("widgets/ y shared/ usan Button o IconButton salvo excepciones justificadas", () => {
  const found = {};
  for (const scope of ["widgets", "shared/components", "app/layouts"])
    for (const path of files(join(root, scope))) {
      const count = (readFileSync(path, "utf8").match(/<button\b/g) || [])
        .length;
      if (count) found[relative(root, path).replaceAll("\\", "/")] = count;
    }
  assert.deepEqual(
    found,
    Object.fromEntries(
      Object.entries(allowed).map(([path, { count }]) => [path, count]),
    ),
  );
});
