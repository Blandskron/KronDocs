import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const script = readFileSync(
  new URL("../public/theme-init.js", import.meta.url),
  "utf8",
);

for (const [current, legacy, light, preference, theme] of [
  [null, null, true, "system", "light"],
  [null, null, false, "system", "dark"],
  ["system", "dark", true, "system", "light"],
  ["light", "dark", false, "light", "light"],
  ["dark", null, true, "dark", "dark"],
  ["invalid", "light", false, "light", "light"],
  [null, "dark", true, "dark", "dark"],
  ["blocked", null, true, "system", "light"],
  [null, null, undefined, "system", "dark"],
]) {
  test(`initial theme with current=${current}, legacy=${legacy}, light=${light}`, () => {
    const dataset = {};
    const meta = {};
    runInNewContext(script, {
      document: { documentElement: { dataset }, querySelector: () => meta },
      window: {
        matchMedia:
          light === undefined ? undefined : () => ({ matches: light }),
      },
      localStorage: {
        getItem(key) {
          if (current === "blocked") throw new Error("storage disabled");
          if (key === "krondocs:density") return null;
          return key === "krondocs:theme" ? current : legacy;
        },
      },
    });
    assert.deepEqual(dataset, {
      theme,
      themePreference: preference,
      density: "default",
    });
    assert.equal(meta.content, theme === "dark" ? "#0d0d0d" : "#ffffff");
  });
}

for (const [saved, expected] of [
  ["compact", "compact"],
  ["default", "default"],
  ["comfortable", "comfortable"],
  ["large", "default"],
  ["", "default"],
]) {
  test("density before first paint for " + JSON.stringify(saved), () => {
    const dataset = {};
    runInNewContext(script, {
      document: { documentElement: { dataset }, querySelector: () => ({}) },
      window: {},
      localStorage: {
        getItem: (key) => (key === "krondocs:density" ? saved : null),
      },
    });
    assert.equal(dataset.density, expected);
  });
}
