import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const frontend = fileURLToPath(new URL("../../", import.meta.url));
let server;
let origin;

test.beforeAll(async () => {
  server = await createServer({
    configFile: fileURLToPath(new URL("../../vite.config.ts", import.meta.url)),
    root: fileURLToPath(new URL("./fixtures/feedback/", import.meta.url)),
    logLevel: "error",
    server: {
      host: "127.0.0.1",
      port: 0,
      hmr: false,
      fs: { allow: [frontend] },
    },
  });
  await server.listen();
  origin = `http://127.0.0.1:${server.httpServer.address().port}`;
});

test.afterAll(async () => {
  await server?.close();
});

async function open(page, theme = "light") {
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto(`${origin}/?theme=${theme}`);
  await expect(page.getByRole("heading", { name: "Feedback" })).toBeVisible();
}

const button = (page, name) => page.getByRole("button", { name, exact: true });

test("Toast anuncia sin robar el foco, se pausa y conserva los errores", async ({
  page,
}) => {
  await page.clock.install();
  await open(page);
  const region = page.getByRole("status", { name: "Notificaciones" });
  await expect(region).toBeAttached();

  await button(page, "Guardar").press("Enter");
  const saved = region.getByText("Cambios guardados.");
  await expect(saved).toBeVisible();
  await expect(button(page, "Guardar")).toBeFocused();

  // Repetir la acción renueva el aviso, no lo apila.
  await button(page, "Guardar").press("Enter");
  await expect(saved).toHaveCount(1);

  await saved.hover();
  await page.clock.runFor(10_000);
  await expect(saved).toBeVisible();
  await page.mouse.move(5, 5);
  await page.clock.runFor(6_100);
  await expect(saved).toHaveCount(0);

  await button(page, "Fallar").press("Enter");
  await page.clock.runFor(60_000);
  const close = button(page, "Cerrar aviso: No se pudo sincronizar.");
  await expect(close).toBeVisible();

  // Al cerrar desde el teclado, el foco vuelve a donde estaba.
  const last = button(page, "Enviar");
  await last.focus();
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(close).toHaveCount(0);
  await expect(last).toBeFocused();
});

test("Tooltip responde a foco y puntero y Escape solo cierra su capa", async ({
  page,
}) => {
  await open(page);
  const trigger = button(page, "Descargar");
  const tip = page.getByText("Descarga una copia en PDF");
  await expect(trigger).toHaveAccessibleDescription(
    "Descarga una copia en PDF",
  );
  await expect(tip).toBeHidden();

  await button(page, "Fallar").focus();
  await page.keyboard.press("Tab");
  await expect(trigger).toBeFocused();
  await expect(tip).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tip).toBeHidden();

  await trigger.hover();
  await expect(tip).toBeVisible();
  await tip.hover();
  await expect(tip).toBeVisible();
  await page.mouse.move(5, 5);
  await expect(tip).toBeHidden();

  await button(page, "Abrir diálogo").click();
  const dialog = page.getByRole("dialog", { name: "Prueba" });
  await dialog.getByRole("button", { name: "Con ayuda" }).hover();
  const inner = dialog.getByText("Ayuda del diálogo");
  await expect(inner).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(inner).toBeHidden();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("Pagination conserva el foco al llegar al final", async ({ page }) => {
  await open(page);
  const nav = page.getByRole("navigation", { name: "Paginación de prueba" });
  const next = nav.getByRole("button", { name: "Página siguiente" });
  await expect(
    nav.getByRole("button", { name: "Página anterior" }),
  ).toBeDisabled();
  await next.press("Enter");
  await expect(nav.getByRole("status")).toHaveText("Página 2 de 2");
  await expect(next).toBeDisabled();
  await expect(next).toBeFocused();
  await next.press("Enter");
  await expect(nav.getByRole("status")).toHaveText("Página 2 de 2");
});

test("los indicadores de espera se detienen con movimiento reducido", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  for (const selector of [
    ".k-spinner",
    ".k-skeleton",
    ".kd-progress:indeterminate",
  ])
    await expect(page.locator(selector).first()).toHaveCSS(
      "animation-name",
      "none",
    );
});

for (const theme of ["light", "dark"]) {
  test(`componentes de I1 sin infracciones de axe en ${theme}`, async ({
    page,
  }, info) => {
    await open(page, theme);
    await button(page, "Guardar").click();
    await button(page, "Fallar").click();
    await button(page, "Descargar").hover();
    await page.screenshot({ path: info.outputPath(`feedback-${theme}.png`) });
    const scan = await new AxeBuilder({ page }).analyze();
    expect(scan.violations).toEqual([]);
  });
}
