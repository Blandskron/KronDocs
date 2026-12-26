import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { attachApiMocks } from "../../../scripts/screenshots/capture_showcase_local.mjs";

const file = "Contrato_Marco_Servicios_2026.pdf";
const pixel = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
const note = { name: "nota.md", mimeType: "text/markdown", buffer: Buffer.from("# Sintética") };

async function open(page, { theme = "light", path = "/documents" } = {}) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await attachApiMocks(page, { theme });
  await page.goto(path);
  await expect(page.getByRole("heading", { name: file })).toBeVisible();
  return errors;
}

async function choose(page, action) {
  await page.getByRole("button", { name: `Acciones de ${file}` }).click();
  await page.getByRole("menuitem", { name: action, exact: true }).click();
}

/** Registra los POST a una ruta y responde con la siguiente respuesta. */
async function reply(page, pattern, ...responses) {
  const bodies = [];
  await page.route(pattern, async (route) => {
    if (route.request().method() === "GET") return route.fallback();
    const body = route.request().postData();
    bodies.push(body?.startsWith("{") ? JSON.parse(body) : body);
    return route.fulfill(responses[Math.min(bodies.length, responses.length) - 1]);
  });
  return bodies;
}

const failure = { status: 503, json: { detail: "Servicio sintético no disponible" } };

for (const theme of ["light", "dark"])
  test(`library dialogs share the KDS panel and pass axe in ${theme}`, async ({ page }) => {
    const errors = await open(page, { theme });
    const dialogs = [
      ["Nueva Carpeta", () => page.getByRole("button", { name: "Nueva Carpeta" }).click()],
      ["Subir documento", () => page.getByRole("button", { name: "Subir Archivo" }).click()],
      ["Cargas y descargas", () => page.getByRole("button", { name: "Cargas y descargas" }).click()],
      [file, () => choose(page, "Mover a carpeta")],
      [file, () => choose(page, "Asignar")],
    ];
    for (const [name, show] of dialogs) {
      await show();
      const dialog = page.getByRole("dialog", { name, exact: true });
      await expect(dialog).toHaveAttribute("data-size", "medium");
      expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true);
      const scan = await new AxeBuilder({ page }).include("dialog[open]").analyze();
      expect(scan.violations, name).toEqual([]);
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
    }
    expect(errors).toEqual([]);
  });

test("a folder shared with the company keeps that visibility", async ({ page }) => {
  await open(page);
  const bodies = await reply(page, "**/api/v1/folders", {
    status: 201,
    json: { folder_id: "f-new", name: "Equipo", visibility: "company" },
  });
  await page.getByRole("button", { name: "Nueva Carpeta" }).click();
  const dialog = page.getByRole("dialog", { name: "Nueva Carpeta" });
  await dialog.getByLabel("Nombre de carpeta").fill("Equipo");
  await dialog.getByLabel("Visibilidad").selectOption("company");
  await expect(dialog.getByText(/verán la carpeta/)).toBeVisible();
  await dialog.getByRole("button", { name: "Crear", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(bodies).toEqual([
    { name: "Equipo", parent_folder_id: null, metadata: {}, visibility: "company", area_id: null },
  ]);
});

/** Perfil tal como lo envía WorkspaceControl: el área sale de la membresía activa. */
async function profileWithArea(page, areaId) {
  await page.route("**/api/workspace/me/", (route) =>
    route.fulfill({
      json: {
        id: "person-1",
        display_name: "Persona Sintética",
        groups: [],
        active_tenant_id: "tenant-demo",
        active_area_id: areaId,
        active_role: "TENANT_ADMIN",
        active_permissions: ["*"],
        tenant_memberships: [{ tenant_id: "tenant-demo", role: "TENANT_ADMIN", area_id: areaId }],
      },
    }));
}

test("a person with an active area can share a folder with it", async ({ page }) => {
  await attachApiMocks(page);
  await profileWithArea(page, "area-1");
  const bodies = await reply(page, "**/api/v1/folders", {
    status: 201,
    json: { folder_id: "f-new", name: "Legal", visibility: "area", area_id: "area-1" },
  });
  await page.goto("/documents");
  await page.getByRole("button", { name: "Nueva Carpeta" }).click();
  const dialog = page.getByRole("dialog", { name: "Nueva Carpeta" });
  await dialog.getByLabel("Nombre de carpeta").fill("Legal");
  await dialog.getByLabel("Visibilidad").selectOption({ label: "Compartida por área" });
  await expect(dialog.getByText(/personas de tu área verán/)).toBeVisible();
  await dialog.getByRole("button", { name: "Crear", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(bodies).toEqual([
    { name: "Legal", parent_folder_id: null, metadata: {}, visibility: "area", area_id: "area-1" },
  ]);
});

test("without an active area the folder dialog does not offer it", async ({ page }) => {
  await attachApiMocks(page);
  await profileWithArea(page, null);
  await page.goto("/documents");
  await page.getByRole("button", { name: "Nueva Carpeta" }).click();
  const options = page.getByRole("dialog", { name: "Nueva Carpeta" }).getByLabel("Visibilidad").locator("option");
  await expect(options).toHaveText(["Privada", "Compartida con la empresa"]);
});

test("assigning explains the failure inside the dialog and allows a retry", async ({ page }) => {
  await open(page);
  const bodies = await reply(page, "**/api/v1/documents/doc-001/assignments", failure, {
    json: { assignment_id: "a", document_id: "doc-001", status: "PENDING" },
  });
  await choose(page, "Asignar");
  const dialog = page.getByRole("dialog", { name: file });
  const submit = dialog.getByRole("button", { name: "Asignar", exact: true });
  await expect(submit).toBeDisabled();
  await dialog.getByLabel("Usuario destino").selectOption({ index: 1 });
  await dialog.getByLabel("Permitir descarga").uncheck();
  await submit.click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await submit.click();
  await expect(dialog).toHaveCount(0);
  expect(bodies).toHaveLength(2);
  expect(bodies[1]).toEqual(bodies[0]);
  expect(bodies[0]).toMatchObject({ allow_download: false, due_at: null });
});

test("a document moves once and the dialog closes", async ({ page }) => {
  await open(page);
  const bodies = await reply(page, "**/library/documents/doc-001/folder", { json: { success: true } });
  await choose(page, "Mover a carpeta");
  const dialog = page.getByRole("dialog", { name: file });
  await dialog.getByRole("button", { name: /Contratos 2026/ }).dblclick();
  await expect(dialog).toHaveCount(0);
  expect(bodies).toEqual([{ folder_id: "fld-1" }]);
});

test("a failed deletion stays open with its reason", async ({ page }) => {
  await open(page);
  await reply(page, "**/api/v1/documents/doc-001", failure, { json: { success: true } });
  await choose(page, "Eliminar");
  const dialog = page.getByRole("dialog", { name: "Confirmar eliminación" });
  await dialog.getByRole("button", { name: "Eliminar" }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await dialog.getByRole("button", { name: "Eliminar" }).click();
  await expect(dialog).toHaveCount(0);
});

test("upload validates before sending, keeps the file on failure and confirms success", async ({ page }) => {
  await open(page);
  const bodies = await reply(page, "**/api/v1/documents/upload", failure, {
    json: { document_id: "doc-new", filename: "nota.md", status: "PROCESSED" },
  });
  await page.getByRole("button", { name: "Subir Archivo" }).click();
  const dialog = page.getByRole("dialog", { name: "Subir documento" });
  const input = dialog.getByLabel("Seleccionar documento");
  const submit = dialog.getByRole("button", { name: "Subir", exact: true });
  await expect(dialog.getByText(/se reconoce con OCR/)).toBeVisible();

  await input.setInputFiles({ name: "programa.exe", mimeType: "application/octet-stream", buffer: Buffer.from("x") });
  await expect(dialog.getByRole("alert")).toContainText("no es un formato admitido");
  await expect(submit).toBeDisabled();
  expect(bodies).toHaveLength(0);

  await input.setInputFiles(note);
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await submit.click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(dialog.getByRole("status").filter({ hasText: "nota.md · " })).toBeVisible();
  await submit.click();
  await expect(dialog.getByText("«nota.md» ya está en tu biblioteca.")).toBeVisible();
  await expect(submit).toBeDisabled();
  expect(bodies).toHaveLength(2);
});

test("a file dropped on the zone is selected", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Subir Archivo" }).click();
  const dialog = page.getByRole("dialog", { name: "Subir documento" });
  const zone = dialog.locator(".kd-dropzone");
  await zone.locator("input").dispatchEvent("dragenter");
  await expect(zone).toHaveAttribute("data-dragging", "true");
  await zone.locator("input").dispatchEvent("dragleave");
  await expect(zone).not.toHaveAttribute("data-dragging");
  // Toda la zona es el control nativo: soltar ahí equivale a elegir.
  const [area, control] = await Promise.all([zone.boundingBox(), zone.locator("input").boundingBox()]);
  expect(control.height).toBeGreaterThanOrEqual(area.height - 2);
  expect(control.width).toBeGreaterThanOrEqual(area.width - 2);
});

test("closing the dialog keeps the upload and the page reports its result", async ({ page }) => {
  await open(page);
  let release;
  const held = new Promise((resolve) => (release = resolve));
  await page.route("**/api/v1/documents/upload", async (route) => {
    await held;
    return route.fulfill({ json: { document_id: "doc-new", filename: "nota.md", status: "PROCESSED" } });
  });
  await page.getByRole("button", { name: "Subir Archivo" }).click();
  const dialog = page.getByRole("dialog", { name: "Subir documento" });
  await dialog.getByLabel("Seleccionar documento").setInputFiles(note);
  await dialog.getByRole("button", { name: "Subir", exact: true }).click();
  await expect(dialog.getByRole("progressbar", { name: "Carga de nota.md" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("Subiendo e indexando «nota.md»…")).toBeVisible();
  release();
  await expect(page.getByText("«nota.md» ya está en tu biblioteca.")).toBeVisible();
  await page.getByRole("button", { name: "Cerrar aviso" }).click();
  await expect(page.getByText("«nota.md» ya está en tu biblioteca.")).toHaveCount(0);
});

for (const [kind, contentType, body] of [
  ["image", "image/png", pixel],
  ["unsupported", "text/csv", Buffer.from("a,b")],
])
  test(`preview handles ${kind} content`, async ({ page }) => {
    await open(page);
    await page.route("**/documents/doc-001/preview", (route) => route.fulfill({ contentType, body }));
    await page.getByRole("button", { name: `Vista rápida de ${file}` }).click();
    const dialog = page.getByRole("dialog", { name: file });
    if (kind === "image") {
      const image = dialog.getByRole("img", { name: `Vista previa de ${file}` });
      await expect(image).toBeVisible();
      expect(await image.evaluate((node) => node.naturalWidth)).toBe(1);
    } else {
      await expect(dialog.getByRole("heading", { name: "Este formato no se puede previsualizar" })).toBeVisible();
      await expect(dialog.getByRole("button", { name: "Descargar", exact: true })).toBeVisible();
    }
    const scan = await new AxeBuilder({ page }).include("dialog[open]").analyze();
    expect(scan.violations).toEqual([]);
    await dialog.getByRole("button", { name: "Cerrar vista previa" }).click();
    await expect(dialog).toHaveCount(0);
  });

test("a PDF opens in the browser reader as a PDF and nothing else", async ({ page }) => {
  await open(page);
  const pdf = Buffer.from("%PDF-1.4\n%%EOF");
  await page.route("**/documents/doc-001/preview", (route) =>
    route.fulfill({ contentType: "application/pdf; charset=binary", body: pdf }));
  await page.getByRole("button", { name: `Vista rápida de ${file}` }).click();
  const frame = page.getByRole("dialog", { name: file }).locator("iframe");
  // Chromium no carga su lector dentro de un sandbox.
  await expect(frame).not.toHaveAttribute("sandbox");
  const type = await frame.evaluate(async (node) => (await (await fetch(node.src)).blob()).type);
  expect(type).toBe("application/pdf");
});

test("dialogs fit a 320 px viewport", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await open(page);
  for (const [button, name] of [
    ["Nueva Carpeta", "Nueva Carpeta"],
    ["Subir Archivo", "Subir documento"],
    ["Google Drive", "Google Drive"],
  ]) {
    await page.getByRole("button", { name: button, exact: true }).click();
    const dialog = page.getByRole("dialog", { name, exact: true });
    await expect(dialog).toBeVisible();
    expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth), name).toBe(true);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }
});
