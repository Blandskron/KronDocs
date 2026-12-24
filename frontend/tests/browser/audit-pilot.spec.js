import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { attachApiMocks } from "../../../scripts/screenshots/capture_showcase_local.mjs";

const LONG_ROW = {
  audit_id: "aud-long",
  tenant_id: "tenant-demo",
  actor_user_id: "usuario.sintetico.con.identificador.muy.largo@ejemplo.test",
  action: "tenant_integration_credentials_rotation_requested_by_admin",
  resource_type: "tenant_integration_configuration",
  metadata: {
    fingerprint: "a".repeat(64),
    detalle: "texto-sin-espacios-".repeat(6),
  },
  created_at: "2026-12-15T12:00:00Z",
};

for (const theme of ["light", "dark"]) {
  test(`auditoría apila las columnas en móvil y conserva el teclado ${theme}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await attachApiMocks(page, { theme });
    await page.goto("/admin/audit");
    const table = page.getByRole("table", { name: "Eventos de auditoría" });
    await expect(table.getByRole("columnheader")).toHaveCount(5);
    const firstRow = table.getByRole("row").nth(1);
    await expect(firstRow.getByRole("cell")).toHaveCount(5);
    for (const cell of await firstRow.getByRole("cell").all()) {
      await expect(cell).toBeVisible();
      const box = await cell.boundingBox();
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }
    await expect(
      page.getByRole("region", { name: "Eventos de auditoría" }),
    ).toHaveCount(0);
    const filter = page.getByRole("textbox", { name: "Filtrar acción" });
    await filter.focus();
    await page.keyboard.press("Tab");
    await expect(page.getByLabel("Orden")).toBeFocused();
    for (const name of ["Exportar CSV", "Actualizar"]) {
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name })).toBeFocused();
    }
    await page.keyboard.press("Tab");
    expect(
      await page.evaluate(() =>
        Boolean(document.activeElement?.closest(".k-data-table")),
      ),
    ).toBe(false);
    expect(
      await page
        .locator("main")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
}

test("auditoría muestra identificadores largos y detalle completos a 390 px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await attachApiMocks(page);
  await page.route("**/api/audit-logs/**", (route) =>
    route.fulfill({
      json: { items: [LONG_ROW], offset: 0, total: 1, limit: 50 },
    }),
  );
  await page.goto("/admin/audit");
  const detail = page.getByRole("cell", { name: /fingerprint/ });
  await expect(detail).toBeVisible();
  const box = await detail.boundingBox();
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await expect(
    page.getByRole("cell", { name: LONG_ROW.actor_user_id }),
  ).toBeVisible();
  expect(
    await page
      .locator("main")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
});

test("auditoría en escritorio estrecho desplaza la tabla en una región etiquetada", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  await attachApiMocks(page);
  await page.goto("/admin/audit");
  const scroll = page.getByRole("region", { name: "Eventos de auditoría" });
  await expect(scroll).toBeVisible();
  await expect(
    page.getByRole("columnheader", { name: "Detalle" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Actualizar" }).focus();
  await page.keyboard.press("Tab");
  await expect(scroll).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(() => scroll.evaluate((el) => el.scrollLeft))
    .toBeGreaterThan(0);
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByRole("button", { name: "Actualizar" })).toBeFocused();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test("auditoría pagina, filtra desde cero, exporta la página y permite reintentar", async ({
  page,
}) => {
  await attachApiMocks(page);
  let fail = false;
  await page.route("**/api/audit-logs/**", (route) => {
    const query = new URL(route.request().url()).searchParams;
    const offset = Number(query.get("offset"));
    const action = query.get("action");
    if (fail)
      return route.fulfill({
        status: 500,
        json: { detail: "Error de prueba" },
      });
    const total = action === "empty" ? 0 : action ? 1 : 51;
    const items = Array.from(
      { length: Math.min(50, Math.max(0, total - offset)) },
      (_, i) => ({
        audit_id: String(offset + i),
        created_at: "2026-12-15T12:00:00Z",
        action: action || "evento_" + (offset + i),
        resource_type: "demo",
        metadata: {},
      }),
    );
    return route.fulfill({ json: { items, offset, total, limit: 50 } });
  });
  await page.goto("/admin/audit");
  const button = (name) => page.getByRole("button", { name });
  await button("Siguiente").click();
  await expect(page.locator("tbody td:nth-child(2)")).toHaveText(["evento_50"]);
  await expect(button("Siguiente")).toBeDisabled();
  const filter = page.getByRole("textbox", { name: "Filtrar acción" });
  await filter.fill("cambio");
  await expect(page.getByRole("cell", { name: "cambio" })).toBeVisible();
  const download = page.waitForEvent("download");
  await button("Exportar CSV").click();
  const csv = await (await download).createReadStream();
  let content = "";
  for await (const chunk of csv) content += chunk;
  expect(content).toContain('"cambio"');
  expect(content).not.toContain("evento_50");
  fail = true;
  await button("Actualizar").click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(button("Exportar CSV")).toBeDisabled();
  fail = false;
  await button("Reintentar").click();
  await expect(page.getByRole("table")).toBeVisible();
  await filter.fill("empty");
  await expect(page.getByText(/Sin eventos registrados/)).toBeVisible();
  await expect(button("Exportar CSV")).toBeDisabled();
});

test("auditoría ordena por fecha en el servidor y vuelve a la primera página", async ({
  page,
}) => {
  await attachApiMocks(page);
  const queries = [];
  await page.route("**/api/audit-logs/**", (route) => {
    const query = new URL(route.request().url()).searchParams;
    queries.push([query.get("order"), query.get("offset")]);
    const items = Array.from({ length: 50 }, (_, i) => ({
      audit_id: String(i),
      created_at: "2026-12-15T12:00:00Z",
      action: `${query.get("order") ?? "desc"}_${i}`,
      resource_type: "demo",
      metadata: {},
    }));
    return route.fulfill({
      json: { items, offset: Number(query.get("offset")), total: 120, limit: 50 },
    });
  });
  await page.goto("/admin/audit");
  const date = page.getByRole("columnheader", { name: "Fecha UTC" });
  await expect(date).toHaveAttribute("aria-sort", "descending");
  await page.getByRole("button", { name: "Siguiente" }).click();
  await expect(page.getByText("Mostrando 51–100 de 120")).toBeVisible();
  await page.getByLabel("Orden").selectOption("asc");
  await expect(date).toHaveAttribute("aria-sort", "ascending");
  await expect(page.getByRole("cell", { name: "asc_0", exact: true })).toBeVisible();
  expect(queries.at(-1)).toEqual(["asc", "0"]);
});
