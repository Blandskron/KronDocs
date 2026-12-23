import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { attachApiMocks } from "../../../scripts/screenshots/capture_showcase_local.mjs";

// Resultado sintético del contrato de import-batch: una nota creada, una sin texto y una rechazada.
const summary = {
  batch_id: "batch-synthetic", created: 1, reused: 0, rejected: 1, failed: 1,
  items: [
    { path_rel: "vacia.md", status: "failed", document_id: "doc-1", reason: "EXTRACTION_FAILED" },
    { path_rel: "buena.md", status: "created", document_id: "doc-2", reason: null },
    { path_rel: "vault/subcarpeta/nota-con-un-nombre-muy-largo-para-pantallas-estrechas.md", status: "rejected", document_id: null, reason: "FILE_TOO_LARGE" },
  ],
};

async function prepare(page, theme) {
  await attachApiMocks(page, { theme });
  const posts = [];
  await page.route("**/test-api/**/api/v1/documents/import-batch", async (route) => {
    posts.push(route.request().method());
    return route.fulfill({ json: summary });
  });
  await page.goto("/applications");
  return posts;
}

const note = (name, body = "# Nota sintética") => ({ name, mimeType: "text/markdown", buffer: Buffer.from(body) });

for (const theme of ["light", "dark"]) {
  test(`batch import reports every item that was not imported in ${theme} (EMB-13)`, async ({ page }) => {
    const posts = await prepare(page, theme);
    const card = page.locator(".ui-batch-card");
    await card.getByLabel("Seleccionar archivo ZIP o notas Markdown").setInputFiles([note("vacia.md", " "), note("buena.md")]);
    await card.getByRole("button", { name: "Importar lote" }).click();
    const result = card.getByRole("status").filter({ hasText: "Importación terminada" });
    await expect(result).toContainText("1 documento importado · 0 ya existían · 1 rechazado · 1 sin indexar");
    await expect(result.getByRole("listitem")).toHaveText([
      "vacia.md: sin texto que indexar",
      "vault/subcarpeta/nota-con-un-nombre-muy-largo-para-pantallas-estrechas.md: supera 5 MiB",
    ]);
    expect(posts).toEqual(["POST"]);
    const scan = await new AxeBuilder({ page }).include(".ui-batch-card").analyze();
    expect(scan.violations).toEqual([]);
  });
}

test("an invalid batch is explained and never sent (EMB-13)", async ({ page }) => {
  const posts = await prepare(page, "light");
  const card = page.locator(".ui-batch-card");
  const zip = (name) => ({ name, mimeType: "application/zip", buffer: Buffer.from("PK") });
  await card.getByLabel("Seleccionar archivo ZIP o notas Markdown").setInputFiles([zip("a.zip"), zip("b.zip")]);
  await expect(card.getByRole("alert")).toHaveText("Importa un único archivo ZIP, o bien notas sueltas sin ZIP.");
  await expect(card.getByRole("button", { name: "Importar lote" })).toBeDisabled();
  expect(posts).toEqual([]);
});

test("batch result fits a mobile viewport", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await prepare(page, "light");
  const card = page.locator(".ui-batch-card");
  await card.getByLabel("Seleccionar archivo ZIP o notas Markdown").setInputFiles([note("buena.md")]);
  await card.getByRole("button", { name: "Importar lote" }).click();
  await expect(card.getByRole("listitem")).toHaveCount(2);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
