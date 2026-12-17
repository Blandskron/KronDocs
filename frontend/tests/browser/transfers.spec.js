import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { attachApiMocks } from "../../../scripts/screenshots/capture_showcase_local.mjs";

// Diario sintético: un activo, un fallido y un completado, en página válida del contrato.
const rows = [
  { transfer_id: "t-run", filename: "informe-sintetico.pdf", direction: "UPLOAD", status: "RUNNING", progress: 65, size_bytes: 2048, metadata: {}, created_at: "2026-12-17T10:00:00Z" },
  { transfer_id: "t-fail", filename: "contrato-sintetico.docx", direction: "DOWNLOAD", status: "FAILED", progress: 40, size_bytes: null, metadata: { error: "Conexión sintética interrumpida" }, created_at: "2026-12-16T09:00:00Z" },
  { transfer_id: "t-done", filename: "acta-sintetica.txt", direction: "UPLOAD", status: "COMPLETED", progress: 100, size_bytes: 512, metadata: {}, created_at: "2026-12-15T08:00:00Z" },
];

async function prepare(page, theme) {
  await attachApiMocks(page, { theme });
  const requests = [];
  let items = rows;
  await page.route("**/test-api/**/api/v1/transfers**", async (route) => {
    const request = route.request();
    requests.push(`${request.method()} ${new URL(request.url()).pathname}`);
    if (request.method() === "DELETE") {
      const removed = items.filter((row) => row.status !== "RUNNING").length;
      items = items.filter((row) => row.status === "RUNNING");
      return route.fulfill({ json: { count: removed } });
    }
    const url = new URL(request.url());
    return route.fulfill({ json: { items, limit: Number(url.searchParams.get("limit")), offset: Number(url.searchParams.get("offset")), has_more: false } });
  });
  return requests;
}

for (const theme of ["light", "dark"]) {
  test(`transfer history is reachable, lazy and accessible in ${theme} (TR-01, TR-02, TR-07)`, async ({ page }) => {
    const requests = await prepare(page, theme);
    await page.goto("/documents");
    const opener = page.getByRole("button", { name: "Cargas y descargas", exact: true });
    await expect(opener).toBeVisible();
    // Visitar la biblioteca no consulta el historial.
    await page.waitForLoadState("networkidle");
    expect(requests).toEqual([]);
    await opener.click();
    const dialog = page.getByRole("dialog", { name: "Cargas y descargas" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("status").filter({ hasText: "3 procesos cargados" })).toBeVisible();
    expect(requests).toEqual(["GET /test-api/api/v1/transfers"]);
    await expect(dialog.getByRole("progressbar", { name: "Progreso de informe-sintetico.pdf" })).toHaveAttribute("aria-valuenow", "65");
    await expect(dialog.getByText("Conexión sintética interrumpida")).toBeVisible();
    await expect(dialog.getByText("512 B", { exact: false })).toBeVisible();
    await expect(dialog.locator("time")).toHaveCount(3);
    const scan = await new AxeBuilder({ page }).include(".transfer-modal").analyze();
    expect(scan.violations).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
    await expect(opener).toBeFocused();
  });
}

test("transfer history fits a mobile viewport", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await prepare(page, "light");
  await page.goto("/documents");
  await page.getByRole("button", { name: "Cargas y descargas", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Cargas y descargas" });
  await expect(dialog.getByText("3 procesos cargados")).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(375);
  expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
});

test("clearing asks for confirmation, keeps active rows and announces the result (TR-06)", async ({ page }) => {
  const requests = await prepare(page, "light");
  await page.goto("/documents");
  await page.getByRole("button", { name: "Cargas y descargas", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Cargas y descargas" });
  await expect(dialog.getByText("3 procesos cargados")).toBeVisible();
  const clear = dialog.getByRole("button", { name: "Limpiar procesos terminados" });
  await clear.click();
  const confirm = page.getByRole("dialog", { name: "Limpiar procesos terminados" });
  await expect(confirm).toContainText("Los procesos activos y los documentos no cambian");
  // La acción segura recibe el foco y Escape solo cierra la confirmación.
  await expect(confirm.getByRole("button", { name: "Cancelar" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(confirm).not.toBeVisible();
  await expect(dialog).toBeVisible();
  expect(requests.filter((request) => request.startsWith("DELETE"))).toEqual([]);
  await clear.click();
  await confirm.getByRole("button", { name: "Limpiar", exact: true }).click();
  await expect(dialog.getByText("Se eliminaron 2 procesos terminados.")).toBeVisible();
  await expect(dialog.getByText("1 proceso cargado")).toBeVisible();
  await expect(dialog.getByText("informe-sintetico.pdf")).toBeVisible();
  expect(requests.filter((request) => request.startsWith("DELETE"))).toEqual(["DELETE /test-api/api/v1/transfers/history"]);
  // Solo quedan activos: limpiar otra vez no tendría efecto.
  await expect(clear).toBeDisabled();
  const scan = await new AxeBuilder({ page }).include(".transfer-modal").analyze();
  expect(scan.violations).toEqual([]);
});
