import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { attachApiMocks } from "../../../scripts/screenshots/capture_showcase_local.mjs";

test.use({ actionTimeout: 5000, viewport: { width: 1280, height: 800 } });

const axe = async (page) => {
  // Espera a que terminen las transiciones de color antes de medir contraste.
  await page.waitForTimeout(260);
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(violations.map(({ id }) => id)).toEqual([]);
};

test("todas las páginas de gestión comparten la misma cabecera", async ({
  page,
}) => {
  await attachApiMocks(page);
  for (const [path, title] of [
    ["/documents", "Documentos"],
    ["/applications", "Aplicaciones"],
    ["/applications/google-drive", "Google Drive"],
    ["/profile", "Mi perfil"],
    ["/admin", "Administración"],
    ["/settings/ai", "Configuración de IA"],
    ["/studio", null],
    ["/admin/audit", null],
  ]) {
    await page.goto(path);
    const header = page.locator("#main-content .kd-page-header");
    await expect(header, path).toHaveCount(1);
    await expect(page.locator("h1"), path).toHaveCount(1);
    await expect(header.locator("h1")).toBeVisible();
    if (title) await expect(header.locator("h1")).toHaveText(title);
  }
});

test("el menú de cuenta se maneja con teclado, también con la barra plegada", async ({
  page,
}) => {
  await attachApiMocks(page);
  await page.goto("/documents");
  const account = page.locator(".sidebar-account");
  const menu = page.getByRole("menu");
  const inside = async () => {
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("menuitem").first()).toBeInViewport({ ratio: 1 });
    await expect(menu.getByRole("menuitem").last()).toBeInViewport({ ratio: 1 });
    // Nada tapa ni recorta el menú.
    expect(
      await menu.getByRole("menuitem").evaluateAll((items) =>
        items.every((item) => {
          const box = item.getBoundingClientRect();
          return [box.left + 4, box.right - 4].every((x) =>
            item.contains(
              document.elementFromPoint(x, box.top + box.height / 2),
            ),
          );
        }),
      ),
    ).toBe(true);
  };

  // El layout lleva el foco al contenido al terminar de cargar la página.
  await expect(page.locator("#main-content")).toBeFocused();
  await account.focus();
  await page.keyboard.press("ArrowUp");
  await inside();
  await expect(
    page.getByRole("menuitem", { name: "Cerrar sesión" }),
  ).toBeFocused();
  await axe(page);
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(account).toBeFocused();

  await page.getByRole("button", { name: "Cerrar menú", exact: true }).click();
  await expect(page.locator(".sidebar.collapsed")).toBeVisible();
  await expect(account).toHaveAccessibleName(/^Cuenta de /);
  await account.click();
  await inside();
  await page.getByRole("menuitem", { name: "Editar perfil" }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(menu).toHaveCount(0);
});

test("la densidad se elige en Apariencia y se conserva al recargar", async ({
  page,
}) => {
  await attachApiMocks(page);
  await page.goto("/profile");
  await page.getByRole("button", { name: "Apariencia", exact: true }).click();
  const group = page.getByRole("group", { name: "Densidad de la interfaz" });
  await expect(
    group.getByRole("button", { name: "Normal", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  const compact = group.getByRole("button", { name: "Compacta", exact: true });
  await compact.click();
  await expect(compact).toHaveAttribute("aria-pressed", "true");
  const root = page.locator("html");
  await expect(root).toHaveAttribute("data-density", "compact");
  await expect(root).toHaveCSS("--kron-size", "36px");
  await axe(page);
  await page.reload();
  await expect(root).toHaveAttribute("data-density", "compact");
});

test("la paleta se recorre con teclado sin mover el foco del campo", async ({
  page,
}) => {
  await attachApiMocks(page);
  await page.goto("/documents");
  await expect(page.locator("#main-content h1")).toBeVisible();
  await page.keyboard.press("Control+k");
  const palette = page.getByRole("dialog", {
    name: "Paleta de comandos rápidos",
  });
  const input = palette.getByRole("combobox");
  const active = palette.locator('[role="option"][aria-selected="true"]');
  await expect(input).toBeFocused();
  await expect(active).toHaveCount(1);
  const first = await active.textContent();
  await axe(page);

  await page.keyboard.press("ArrowUp");
  await expect(active).toContainText("Auditoría de seguridad");
  await expect(active).toBeInViewport({ ratio: 0.95 });
  await expect(input).toHaveAttribute(
    "aria-activedescendant",
    await active.getAttribute("id"),
  );
  await page.keyboard.press("ArrowDown");
  await expect(active).toHaveText(first);
  await expect(input).toBeFocused();

  await input.fill("no existe");
  await expect(palette.getByRole("status")).toContainText("Sin resultados");
  await expect(palette.getByRole("listbox")).toHaveCount(0);
  await axe(page);

  await input.fill("perfil");
  await expect(active).toContainText("Mi perfil");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/profile$/);
  await expect(palette).toHaveCount(0);

  await page.keyboard.press("Control+k");
  await page.keyboard.press("Escape");
  await expect(palette).toHaveCount(0);
});
