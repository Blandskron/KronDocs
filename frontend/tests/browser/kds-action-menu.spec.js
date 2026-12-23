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
    root: fileURLToPath(new URL("./fixtures/action-menu/", import.meta.url)),
    logLevel: "error",
    server: {
      host: "127.0.0.1",
      port: 0,
      hmr: false,
      fs: { allow: [frontend] },
    },
  });
  await server.listen();
  const { port } = server.httpServer.address();
  origin = `http://127.0.0.1:${port}`;
});

test.afterAll(async () => {
  await server?.close();
});

async function open(page, theme = "light") {
  await page.setViewportSize({ width: 1024, height: 700 });
  await page.goto(`${origin}/?theme=${theme}`);
  await expect(page.getByRole("button", { name: "Antes" })).toBeVisible();
}

test("ActionMenu sigue el patrón APG Menu Button con teclado", async ({
  page,
}) => {
  await open(page);
  const trigger = page.getByRole("button", {
    name: "Acciones de Contrato.pdf",
  });
  const last = page.getByLabel("Última acción");

  await expect(trigger).toHaveAttribute("aria-haspopup", "menu");
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await page.getByRole("button", { name: "Antes" }).focus();
  await page.keyboard.press("Tab");
  await expect(trigger).toBeFocused();

  // Enter abre y enfoca el primer ítem; el menú se nombra con el botón.
  await page.keyboard.press("Enter");
  const menu = page.getByRole("menu", { name: "Acciones de Contrato.pdf" });
  await expect(menu).toBeVisible();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await expect(trigger).toHaveAttribute(
    "aria-controls",
    await menu.getAttribute("id"),
  );
  const item = (name) => menu.getByRole("menuitem", { name });
  await expect(item("Abrir")).toBeFocused();
  await expect(menu.getByRole("menuitem")).toHaveCount(4);
  // Foco visible en el ítem activo: contorno de 3 px además del fondo.
  await expect(item("Abrir")).toHaveCSS("outline-style", "solid");
  await expect(item("Abrir")).toHaveCSS("outline-width", "3px");

  // Flechas con ciclo, Inicio y Fin; el deshabilitado se enfoca pero no actúa.
  await page.keyboard.press("ArrowDown");
  await expect(item("Descargar")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(item("Mover")).toBeFocused();
  await expect(item("Mover")).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Enter");
  await expect(menu).toBeVisible();
  await expect(last).toHaveText("ninguna");
  await page.keyboard.press("End");
  await expect(item("Eliminar")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(item("Abrir")).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(item("Eliminar")).toBeFocused();
  await page.keyboard.press("Home");
  await expect(item("Abrir")).toBeFocused();

  // Búsqueda por la primera letra.
  await page.keyboard.press("d");
  await expect(item("Descargar")).toBeFocused();

  // Escape cierra y devuelve el foco al botón.
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute("aria-expanded", "false");

  // ↑ abre en el último ítem; Espacio elige y devuelve el foco.
  await page.keyboard.press("ArrowUp");
  await expect(item("Eliminar")).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(item("Descargar")).toBeFocused();
  await page.keyboard.press("Space");
  await expect(menu).toBeHidden();
  await expect(last).toHaveText("Contrato: Descargar");
  await expect(trigger).toBeFocused();

  // ↓ abre en el primer ítem; Tab cierra y deja avanzar el foco.
  await page.keyboard.press("ArrowDown");
  await expect(item("Abrir")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(menu).toBeHidden();
  await expect(page.getByRole("button", { name: "Después" })).toBeFocused();
});

for (const theme of ["light", "dark"]) {
  test(`ActionMenu con ratón, posición, elevación y axe en ${theme}`, async ({
    page,
  }) => {
    await open(page, theme);
    const trigger = page.getByRole("button", {
      name: "Acciones de Contrato.pdf",
    });
    await trigger.click();
    const menu = page.getByRole("menu", { name: "Acciones de Contrato.pdf" });
    await expect(menu).toHaveAttribute("data-placement", "bottom");
    // Cerca del borde izquierdo se alinea al inicio y no se recorta.
    await expect(menu).toHaveAttribute("data-align", "start");
    const first = await menu.boundingBox();
    expect(first.x).toBeGreaterThanOrEqual(8);
    expect(first.y + first.height).toBeLessThanOrEqual(700);

    const style = await menu.evaluate((element) => {
      const probe = document.createElement("i");
      const resolve = (value) => {
        probe.style.color = value;
        document.body.append(probe);
        const resolved = getComputedStyle(probe).color;
        probe.remove();
        return resolved;
      };
      const s = getComputedStyle(element);
      return {
        shadow: s.boxShadow,
        background: resolve(s.backgroundColor),
        page: resolve(getComputedStyle(document.body).backgroundColor),
        zIndex: s.zIndex,
      };
    });
    // FB-06: sombra presente y superficie distinta del lienzo en ambos temas.
    expect(style.shadow).not.toBe("none");
    expect(style.background).not.toBe(style.page);
    expect(Number(style.zIndex)).toBeGreaterThan(0);

    const scan = await new AxeBuilder({ page }).include("main").analyze();
    expect(scan.violations).toEqual([]);

    // Clic fuera cierra sin mover el foco al botón.
    await page.getByLabel("Última acción").click();
    await expect(menu).toBeHidden();

    // El ratón elige y el foco vuelve al botón.
    await trigger.click();
    await menu.getByRole("menuitem", { name: "Eliminar" }).click();
    await expect(page.getByLabel("Última acción")).toHaveText(
      "Contrato: Eliminar",
    );
    await expect(trigger).toBeFocused();

    // Sin espacio debajo, el menú se abre hacia arriba y queda visible.
    const bottom = page.getByRole("button", { name: "Acciones de Anexo.pdf" });
    await bottom.click();
    const upward = page.getByRole("menu", { name: "Acciones de Anexo.pdf" });
    await expect(upward).toHaveAttribute("data-placement", "top");
    const box = await upward.boundingBox();
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(700);
    await expect(upward).toHaveAttribute("data-align", "end");
    expect(box.x).toBeGreaterThanOrEqual(8);
    expect(box.x + box.width).toBeLessThanOrEqual(1024);
  });
}
