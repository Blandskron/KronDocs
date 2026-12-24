import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { attachApiMocks } from "../../../scripts/screenshots/capture_showcase_local.mjs";

const pages = [
  "/",
  "/documents",
  "/applications",
  "/profile",
  "/settings/ai",
  "/studio",
  "/admin",
  "/admin/audit",
];
const drawer = (page) =>
  page.getByRole("dialog", { name: "Navegación principal", exact: true });
const trigger = (page) =>
  page.getByRole("button", { name: "Abrir navegación", exact: true });

test.use({ actionTimeout: 5000 });

for (const width of [390, 768])
  test(`cada página ofrece una sola barra móvil y todo el ancho a ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await attachApiMocks(page);
    for (const path of pages) {
      await page.goto(path);
      await expect(page.locator("main")).toHaveCount(1);
      await expect(page.getByText("Cargando página…")).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: /^(abrir navegación|men[uú]|abrir men[uú])$/i }),
      ).toHaveCount(1);
      await expect(page.locator(".sidebar")).toHaveCount(0);
      const main = await page.locator("#main-content").boundingBox();
      const bar = await page.locator(".app-topbar").boundingBox();
      expect(main.width, path).toBeGreaterThan(width - 20);
      expect(main.y, path).toBeGreaterThanOrEqual(bar.y + bar.height);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        path,
      ).toBe(true);
    }
  });

test("el cajón de tablet navega, se cierra y lleva el foco al contenido", async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await attachApiMocks(page);
  await page.goto("/documents");
  await trigger(page).click();
  await expect(drawer(page)).toBeVisible();
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(violations.map(({ id }) => id)).toEqual([]);

  await page.keyboard.press("Escape");
  await expect(drawer(page)).toHaveCount(0);
  await expect(trigger(page)).toBeFocused();

  await trigger(page).click();
  await drawer(page).getByRole("button", { name: "Studio", exact: true }).click();
  await expect(page).toHaveURL(/\/studio$/);
  await expect(drawer(page)).toHaveCount(0);
  await expect(page.locator("#main-content")).toBeFocused();

  // La acción del menú de cuenta también cierra el cajón.
  await trigger(page).click();
  await page.locator(".sidebar-account").click();
  await page.getByRole("menuitem", { name: /Crear grupos/ }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(drawer(page)).toHaveCount(0);

  // Al ensanchar la ventana, el cajón no queda pendiente de reabrirse.
  await trigger(page).click();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(drawer(page)).toHaveCount(0);
  await expect(page.locator(".sidebar")).toBeVisible();
  await page.setViewportSize({ width: 768, height: 1024 });
  await expect(trigger(page)).toBeVisible();
  await expect(drawer(page)).toHaveCount(0);
});

test("la barra lateral conserva su estado y señala la sección al navegar", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await attachApiMocks(page);
  await page.goto("/documents");
  await expect(page.locator(".app-topbar")).toHaveCount(0);
  await page.getByRole("button", { name: "Cerrar menú", exact: true }).click();
  await expect(page.locator(".sidebar.collapsed")).toBeVisible();

  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await nav.getByRole("button", { name: "Auditoría", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/audit$/);
  await expect(page.locator(".sidebar.collapsed")).toBeVisible();
  await expect(page.locator("#main-content")).toBeFocused();
  await expect(nav.locator('[aria-current="page"]')).toHaveText("Auditoría");

  for (const [path, label] of [
    ["/applications/google-drive", "Aplicaciones"],
    ["/documents/assignments", "Documentos"],
  ]) {
    await page.goto(path);
    await expect(nav.locator('[aria-current="page"]')).toHaveText(label);
  }
});

test("el historial es el mismo en toda la aplicación y Nuevo chat crea uno solo", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await attachApiMocks(page);
  let created = 0;
  await page.route("**/api/v1/conversations/*/messages*", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route("**/api/v1/conversations/*/documents", (route) =>
    route.fulfill({ json: { document_ids: [] } }),
  );
  await page.route("**/api/v1/conversations", (route) => {
    if (route.request().method() !== "POST")
      return route.fulfill({
        json: [{ conversation_id: "conv-1", title: "Consulta previa" }],
      });
    created += 1;
    return route.fulfill({
      json: { conversation_id: "conv-nueva", title: "Conversación nueva" },
    });
  });
  const history = page.getByRole("navigation", {
    name: "Historial de conversaciones",
  });
  await page.goto("/admin");
  await expect(history).toContainText("Consulta previa");

  await page.getByRole("button", { name: "Nuevo chat", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(history.locator('[aria-current="true"]')).toHaveText(
    "Conversación nueva",
  );
  await expect(history).toContainText("Consulta previa");
  expect(created).toBe(1);

  // Desde el propio chat, además descarta el borrador.
  const composer = page.locator(".composer-box textarea");
  await composer.fill("Borrador sintético");
  await page.getByRole("button", { name: "Nuevo chat", exact: true }).click();
  await expect(composer).toHaveValue("");
  await expect.poll(() => created).toBe(2);
});
