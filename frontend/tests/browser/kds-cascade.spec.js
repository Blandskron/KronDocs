import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { attachApiMocks } from "../../../scripts/screenshots/capture_showcase_local.mjs";

// La especificidad puede ocultar una inversión de imports en el CSS compilado.
test("orden de capas e imports del shell", () => {
  const css = readFileSync(
    new URL("../../src/shared/styles/index.css", import.meta.url),
    "utf8",
  );
  const directives = css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .match(/@(?:import|layer)\s+[^;{]+;/g);
  expect(directives).toEqual([
    "@layer krondocs-legacy, kron, krondocs-extensions;",
    '@import "@blandskron/design-system/core.css";',
    '@import "@blandskron/design-system/brands/krondocs.css";',
    '@import "./legacy/index.css";',
    '@import "./kds-bridge.css";',
    '@import "./extensions/tokens.css" layer(krondocs-extensions);',
    '@import "./extensions/typography.css" layer(krondocs-extensions);',
    '@import "./extensions/button.css" layer(krondocs-extensions);',
    '@import "./extensions/field.css" layer(krondocs-extensions);',
    '@import "./extensions/dialog.css" layer(krondocs-extensions);',
    '@import "./extensions/choice.css" layer(krondocs-extensions);',
    '@import "./extensions/card.css" layer(krondocs-extensions);',
    '@import "./extensions/avatar.css" layer(krondocs-extensions);',
    '@import "./extensions/badge.css" layer(krondocs-extensions);',
    '@import "./extensions/alert.css" layer(krondocs-extensions);',
    '@import "./extensions/menu.css" layer(krondocs-extensions);',
    '@import "./extensions/table.css" layer(krondocs-extensions);',
    '@import "./extensions/empty-state.css" layer(krondocs-extensions);',
    '@import "./extensions/error-state.css" layer(krondocs-extensions);',
    '@import "./extensions/loading.css" layer(krondocs-extensions);',
    '@import "./extensions/progress.css" layer(krondocs-extensions);',
    '@import "./extensions/pagination.css" layer(krondocs-extensions);',
    '@import "./extensions/form-section.css" layer(krondocs-extensions);',
    '@import "./extensions/tooltip.css" layer(krondocs-extensions);',
    '@import "./extensions/toast.css" layer(krondocs-extensions);',
    '@import "./extensions/page-header.css" layer(krondocs-extensions);',
    '@import "./extensions/segmented.css" layer(krondocs-extensions);',
    '@import "./extensions/stat.css" layer(krondocs-extensions);',
    '@import "./extensions/command-palette.css" layer(krondocs-extensions);',
  ]);
});

for (const theme of ["light", "dark"]) {
  test(`prioridad de estilos en el shell y controles KDS en ${theme}`, async ({
    page,
  }) => {
    await attachApiMocks(page, { theme });
    await page.goto("/");
    await expect(page.locator(".sidebar")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    const styles = await page.evaluate(() => {
      const probes = document.createElement("section");
      probes.innerHTML =
        '<button class="k-button" disabled>Guardar</button><input class="k-input" aria-label="Filtro">';
      document.body.append(probes);
      const input = probes.querySelector("input");
      input.focus();
      const button = getComputedStyle(probes.querySelector("button"));
      const field = getComputedStyle(input);
      return {
        body: getComputedStyle(document.body).backgroundColor,
        root:
          getComputedStyle(document.querySelector("#root")).height ===
          innerHeight + "px",
        sidebar: getComputedStyle(document.querySelector(".sidebar"))
          .backgroundColor,
        disabled: [button.opacity, button.cursor],
        input: [field.padding, field.outlineOffset],
      };
    });
    expect(styles).toEqual({
      body: theme === "light" ? "rgb(250, 250, 250)" : "rgb(20, 20, 20)",
      root: true,
      sidebar: theme === "light" ? "rgb(245, 245, 245)" : "rgb(28, 28, 28)",
      disabled: ["0.55", "not-allowed"],
      input: ["8px 16px", "2px"],
    });
  });
}

for (const theme of ["light", "dark"]) {
  test(`escala KDS e iconos compartidos en ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await attachApiMocks(page, { theme });
    await page.goto("/documents");
    const title = page
      .getByRole("heading", { name: "Documentos", exact: true })
      .first();
    await expect(title).toHaveCSS("font-size", "32px");
    await expect(title).toHaveCSS("font-weight", "650");
    await expect(page.locator("body")).toHaveCSS("font-family", /Inter/);
    await expect(page.locator("body")).toHaveCSS("font-size", "16px");
    const icon = page
      .getByRole("group", { name: "Preferencia de tema" })
      .locator("svg")
      .first();
    await expect(icon).toHaveAttribute("aria-hidden", "true");
    await expect(icon).toHaveCSS("width", "14px");
    const sizes = await page.evaluate(() => {
      const section = document.createElement("section");
      document.body.append(section);
      const result = ["h1", "h2", "h3", "h4", "small", "code"].map((tag) => {
        const element = document.createElement(tag);
        section.append(element);
        const style = getComputedStyle(element);
        return tag === "code"
          ? style.fontFamily.split(",")[0].replaceAll('"', "")
          : style.fontSize;
      });
      section.remove();
      document.body.style.setProperty("--kron-icon", "30px");
      return result;
    });
    expect(sizes).toEqual([
      "32px",
      "22px",
      "18px",
      "16px",
      "14px",
      "JetBrains Mono",
    ]);
    await expect(icon).toHaveCSS("width", "21px");
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(title).toHaveCSS("font-size", "24px");
  });
}

for (const theme of ["light", "dark"]) {
  test(`botones KDS: área táctil, hover y contraste en ${theme}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await attachApiMocks(page, { theme });
    await page.goto("/");
    const toggle = page.getByRole("button", { name: "Cerrar menú" });
    await expect(toggle).toHaveAttribute("data-shape", "square");
    const box = await toggle.boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(40);
    expect(box.height).toBeGreaterThanOrEqual(40);

    await page.evaluate(() => {
      const section = document.createElement("section");
      section.id = "kds-button-probes";
      section.innerHTML =
        '<button class="k-button" data-variant="danger">Eliminar</button>' +
        '<button class="k-button" data-variant="secondary" data-shape="square" aria-label="Menú">≡</button>';
      document.body.append(section);
    });
    const danger = page.locator("#kds-button-probes [data-variant=danger]");
    // global.css usa `font: inherit`; el peso de KDS debe conservarse.
    await expect(danger).toHaveCSS("font-weight", "650");
    const square = page.locator("#kds-button-probes [data-shape=square]");
    const before = await square.evaluate(
      (element) => getComputedStyle(element).backgroundColor,
    );
    await square.hover();
    // D-06: el subrayado de KDS no se anula; el icono necesita además fondo.
    const hovered = await square.evaluate(
      (element) => getComputedStyle(element).backgroundColor,
    );
    expect(hovered).not.toBe(before);
    const squareBox = await square.boundingBox();
    expect(squareBox.width).toBe(squareBox.height);
    expect(squareBox.width).toBeGreaterThanOrEqual(40);

    const scan = await new AxeBuilder({ page })
      .include("#kds-button-probes")
      .withRules(["color-contrast", "button-name"])
      .analyze();
    expect(scan.violations).toEqual([]);
    await expect(danger).not.toHaveCSS(
      "color",
      await square.evaluate((element) => getComputedStyle(element).color),
    );
  });
}

for (const theme of ["light", "dark"]) {
  test(`campos KDS: densidad, error y contraste en ${theme}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await attachApiMocks(page, { theme });
    await page.goto("/");
    await expect(page.locator(".sidebar")).toBeVisible();
    await page.evaluate(() => {
      const section = document.createElement("section");
      section.id = "kds-field-probes";
      section.innerHTML = `
        <div class="k-field">
          <label for="probe-ok">Nombre</label>
          <input id="probe-ok" class="k-input" aria-describedby="probe-ok-hint">
          <p id="probe-ok-hint" data-field-hint>Como aparece en tu perfil.</p>
        </div>
        <div class="k-field" data-invalid="true">
          <label for="probe-bad">Correo</label>
          <input id="probe-bad" class="k-input" aria-invalid="true" aria-describedby="probe-bad-error">
          <p id="probe-bad-error" data-field-error>Escribe un correo válido.</p>
        </div>
        <div class="kron" data-density="compact">
          <div class="k-field">
            <label for="probe-compact">Compacto</label>
            <input id="probe-compact" class="k-input">
          </div>
        </div>`;
      document.body.append(section);
    });
    const ok = page.locator("#probe-ok");
    const bad = page.locator("#probe-bad");
    await expect(ok).toHaveCSS("border-top-width", "1px");
    await expect(bad).toHaveCSS("border-top-width", "2px");
    expect(
      await bad.evaluate((element) => getComputedStyle(element).borderTopColor),
    ).not.toBe(
      await ok.evaluate((element) => getComputedStyle(element).borderTopColor),
    );
    // La densidad de KDS fija la altura mínima del control.
    await expect(ok).toHaveCSS("min-height", "44px");
    await expect(page.locator("#probe-compact")).toHaveCSS(
      "min-height",
      "36px",
    );
    await ok.focus();
    await expect(ok).toHaveCSS("outline-style", "solid");

    const scan = await new AxeBuilder({ page })
      .include("#kds-field-probes")
      .withRules(["color-contrast", "label", "aria-valid-attr-value"])
      .analyze();
    expect(scan.violations).toEqual([]);
  });
}

for (const theme of ["light", "dark"]) {
  test(`firma KronDocs by Blandskron con el logo del tema ${theme}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await attachApiMocks(page, { theme });
    await page.goto("/");
    const tone = theme === "light" ? "black" : "white";
    const logo = page.locator(".sidebar-top").getByRole("img", { name: "KronDocs" });
    await expect(logo).toHaveCount(1);
    await expect(logo).toHaveAttribute("src", `/brand/krondocs-logo-${tone}.webp`);
    expect(await logo.evaluate((image) => image.complete && image.naturalWidth)).toBe(2000);
    const signature = page.locator(".sidebar-top .brand-signature");
    await expect(signature).toBeVisible();
    const visible = signature.getByRole("img", { name: "Blandskron" });
    await expect(visible).toHaveCount(1);
    await expect(visible).toHaveAttribute("src", `/brand/blandskron-logo-${tone}.webp`);
    await expect(visible).toHaveCSS("height", "14px");
    expect(
      await visible.evaluate((image) => image.complete && image.naturalWidth),
    ).toBe(2000);
    await expect(signature).toContainText("by");

    await page.getByRole("button", { name: "Cerrar menú" }).click();
    await expect(page.locator(".sidebar .brand-signature")).toHaveCount(0);
    await expect(logo).toHaveAttribute("src", `/brand/krondocs-symbol-${tone}.webp`);
  });
}

test("botones migrados de widgets conservan nombre y área táctil", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await attachApiMocks(page, { theme: "light" });
  await page.goto("/");
  for (const name of ["Adjuntar documento", "Enviar pregunta"]) {
    const button = page.getByRole("button", { name });
    await expect(button).toHaveAttribute("data-shape", "square");
    const box = await button.boundingBox();
    expect([box.width, box.height]).toEqual([44, 44]);
  }
  await expect(
    page.getByRole("button", { name: "Enviar pregunta" }),
  ).toHaveAttribute("data-variant", "primary");
  const remove = page.getByRole("button", { name: /^Eliminar chat / }).first();
  await expect(remove).toHaveAttribute("data-shape", "square");
  const box = await remove.boundingBox();
  expect([box.width, box.height]).toEqual([36, 36]);
});
