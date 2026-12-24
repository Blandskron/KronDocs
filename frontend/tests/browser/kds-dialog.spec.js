import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { attachApiMocks } from "../../../scripts/screenshots/capture_showcase_local.mjs";

const file = "Contrato_Marco_Servicios_2026.pdf";

for (const theme of ["light", "dark"]) {
  test(`ConfirmModal sobre .k-dialog: foco, teclado y axe en ${theme}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await attachApiMocks(page, { theme });
    await page.goto("/documents");
    await page.getByRole("button", { name: `Acciones de ${file}` }).click();
    await page.getByRole("menuitem", { name: "Eliminar", exact: true }).click();

    const dialog = page.getByRole("dialog", { name: "Confirmar eliminación" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveClass(/\bk-dialog\b/);
    await expect(dialog).toHaveAccessibleDescription(
      new RegExp(`eliminar "${file.replaceAll(".", "\\.")}"`),
    );
    expect((await dialog.boundingBox()).width).toBeLessThanOrEqual(420);

    const cancel = dialog.getByRole("button", { name: "Cancelar" });
    const confirm = dialog.getByRole("button", { name: "Eliminar" });
    await expect(cancel).toBeFocused();
    await expect(confirm).toHaveAttribute("data-variant", "danger");
    await page.keyboard.press("Tab");
    await expect(confirm).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(cancel).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(confirm).toBeFocused();

    const scan = await new AxeBuilder({ page })
      .include(".confirm-modal")
      .analyze();
    expect(scan.violations).toEqual([]);

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  });
}

test("los diálogos conservan el ancho de su consumidor", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await attachApiMocks(page, { theme: "light" });
  await page.goto("/documents");
  const trigger = page.getByRole("button", { name: "Nueva Carpeta" });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Nueva Carpeta" });
  await expect(dialog).toHaveClass(/\bk-dialog\b/);
  // KDS limita a 32rem; el consumidor pide 560 px.
  expect((await dialog.boundingBox()).width).toBe(560);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/documents");
  await trigger.click();
  expect((await dialog.boundingBox()).width).toBeLessThanOrEqual(390 - 24);
});
