import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { KdsCard, KdsInset } from "@/shared/ui/kds/index";

test("Card y Inset fijan elemento y clase de KDS", () => {
  assert.equal(
    renderToStaticMarkup(
      createElement(
        KdsCard,
        { "aria-labelledby": "t", className: "extra" },
        "x",
      ),
    ),
    '<section aria-labelledby="t" class="k-card extra">x</section>',
  );
  assert.equal(
    renderToStaticMarkup(createElement(KdsCard, { as: "article" })),
    '<article class="k-card"></article>',
  );
  assert.equal(
    renderToStaticMarkup(createElement(KdsInset, { layout: "row" }, "y")),
    '<div data-layout="row" class="k-inset">y</div>',
  );
  assert.equal(
    renderToStaticMarkup(createElement(KdsInset)),
    '<div class="k-inset"></div>',
  );
});

test("las tarjetas genéricas legadas no vuelven al código", () => {
  const root = fileURLToPath(new URL("../src/", import.meta.url));
  const legacy = /settings-ai-card(?!-)|ui-subcard/;
  const offenders = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (
        /\.(tsx?|css)$/.test(path) &&
        legacy.test(readFileSync(path, "utf8"))
      )
        offenders.push(path);
    }
  };
  walk(root);
  assert.deepEqual(offenders, []);
});
