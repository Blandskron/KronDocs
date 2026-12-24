import { test, expect } from "@playwright/test";
import { mockKronIam } from "./fixtures/kroniam.js";
import { normalizeAuthUser } from "../../src/entities/auth/model/auth.user.ts";

const person = (id = 123, admin = false) => ({ id, username: `synthetic-${id}`, is_superuser: admin,
  active_tenant_id: "tenant-one", active_role: admin ? "TENANT_ADMIN" : "USER", active_permissions: ["use_chat"],
  tenant_memberships: [{ tenant_id: "tenant-one", tenant_name: "Empresa uno", role: admin ? "TENANT_ADMIN" : "USER" }] });
const access = (user, jti = "initial") => `synthetic.${Buffer.from(JSON.stringify({ ...user, jti })).toString("base64url")}.synthetic`;
const latch = () => { let release; const promise = new Promise((resolve) => { release = resolve; }); return { promise, release }; };

async function prepare(page, user, respond, issue = () => null) {
  const errors = [];
  await mockKronIam(page, issue);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(({ user, token }) => {
    window.__BLANDSKRON_CONFIG__ = Object.fromEntries(["WORKSPACE_CONTROL", "PROFILE", "RAG_CHAT", "RAG_DOCUMENT", "DOCUMENT_SEARCH",
      "DOCUMENT_ACCESS", "DOCUMENT_LIBRARY", "DOCUMENT_TRANSFER", "DOCUMENT_EXPORT", "GOOGLE_DRIVE_IMPORT", "CONVERSATION"]
      .map((key) => [`VITE_${key}_BASE_URL`, `${location.origin}/test-api`]));
    localStorage.setItem("blandskron.auth", JSON.stringify({ user, access: token, refresh: "synthetic-refresh",
      username: user.username, sessionId: "11111111-1111-1111-1111-111111111111" }));
  }, { user: normalizeAuthUser(user), token: access(user) });
  await page.route("**/test-api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const json = (body, status = 200) => route.fulfill({ json: body, status });
    if (await respond(route, path, json)) return;
    if (path.endsWith("/me/")) return json(user);
    if (path.endsWith("/profile")) return json({ profile_id: null, user_id: String(user.id), version: 0, additional_info: {} });
    if (path.endsWith("/transfers")) return json({ items: [], has_more: false, offset: 0, limit: 50 });
    if (path.endsWith("/conversations") && route.request().method() === "POST") return json({ conversation_id: "synthetic-conversation", title: "Chat sintético" });
    if (path.endsWith("/directory/")) return json({ members: [] });
    if (path.endsWith("/tenants/")) return json([{ tenant_id: "tenant-one", name: "Empresa uno" }, { tenant_id: "tenant-two", name: "Empresa dos" }]);
    return json([]);
  });
  return errors;
}

test("401s from separate services share one refresh and preserve the profile", async ({ page }) => {
  const user = person(), gate = latch(), rejected = new Set(); let refreshes = 0;
  const errors = await prepare(page, user, async (route, path, json) => {
    if ((path.endsWith("/me/") || path.endsWith("/profile")) && route.request().headers().authorization === `Bearer ${access(user)}`) {
      rejected.add(path); await json({ detail: "synthetic expired access" }, 401); return true;
    }
    return false;
  }, async () => { refreshes++; await gate.promise; return { access: access(user, "renewed") }; });
  await page.goto("/profile");
  await expect.poll(() => rejected.size).toBe(2);
  gate.release();
  await expect(page.getByLabel("Nombre Completo")).toBeVisible();
  await expect.poll(() => refreshes).toBe(1);
  expect(errors).toEqual([]);
});

test("signing out ends the KronIAM session and another person can sign in", async ({ page }) => {
  const old = person(), next = person(456);
  const errors = await prepare(page, old, async (route, path, json) => {
    if (path.endsWith("/me/") && route.request().headers().authorization === `Bearer ${access(next)}`) { await json(next); return true; }
    return false;
  }, () => ({ access: access(next) }));
  // La sesión sembrada solo existe en la primera carga.
  await page.addInitScript(() => {
    if (sessionStorage.getItem("seeded")) localStorage.removeItem("blandskron.auth");
    sessionStorage.setItem("seeded", "1");
  });
  await page.goto("/profile");
  await page.locator(".sidebar-account").click();
  await page.getByRole("menuitem", { name: "Cerrar sesión" }).click();
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
  await page.getByRole("button", { name: "Continuar con KronIAM" }).click();
  await expect(page.locator(".sidebar-account")).toContainText(next.username);
  await expect(page).not.toHaveURL(/code=/);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("blandskron.auth")).user.id)).toBe(456);
  expect(errors).toEqual([]);
});

test("a person without an approved membership sees the pending screen and gets no session", async ({ page }) => {
  let approved = false;
  const user = person();
  const errors = await prepare(page, user, async (route, path, json) => {
    if (path.endsWith("/me/") && !approved) { await json({ detail: "Tu acceso está pendiente de aprobación." }, 403); return true; }
    return false;
  }, () => ({ access: access(user) }));
  await page.goto("/profile");
  await expect(page.getByRole("heading", { name: "Acceso pendiente" })).toBeVisible();
  await expect(page.getByRole("alert")).toContainText("pendiente de aprobación");
  expect(await page.evaluate(() => localStorage.getItem("blandskron.auth"))).toBeNull();
  await expect(page.getByRole("button", { name: "Usar otra cuenta" })).toBeVisible();
  approved = true;
  await page.getByRole("button", { name: "Volver a intentar" }).click();
  await expect(page.locator(".sidebar-account")).toContainText(user.username);
  expect(errors).toEqual([]);
});

test("an administrator approves a member and adds a person from the directory", async ({ page }) => {
  const members = [{ membership_id: "m-1", tenant_id: "tenant-one", principal_id: "p-1", role: "USER", status: "PENDING", display_name: "Ana Prueba", email: "ana@example.com" }];
  const writes = [];
  const errors = await prepare(page, person(123, true), async (route, path, json) => {
    const request = route.request();
    if (request.method() === "PATCH" || (request.method() === "POST" && path.endsWith("/members/"))) {
      writes.push([path.replace("/test-api", ""), request.postDataJSON()]);
      if (request.method() === "PATCH") members[0].status = "ACTIVE";
      await json(members[0]); return true;
    }
    if (path.endsWith("/members/")) { await json(members); return true; }
    if (path.endsWith("/directory/")) { await json({ members: [
      { external_sub: "s-1", display_name: "Ana Prueba", email: "ana@example.com", membership_id: "m-1" },
      { external_sub: "s-2", display_name: "Beto Prueba", email: "beto@example.com", membership_id: null },
    ] }); return true; }
    return false;
  });
  await page.goto("/admin");
  await page.getByRole("button", { name: "Dar acceso a Ana Prueba" }).click();
  await expect(page.getByRole("button", { name: "Quitar acceso a Ana Prueba" })).toBeVisible();
  await expect(page.getByLabel("Persona").getByRole("option")).toHaveText(["Selecciona una persona", "Beto Prueba - beto@example.com"]);
  await page.getByLabel("Persona").selectOption("s-2");
  await page.getByRole("button", { name: "Dar acceso", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Persona añadida" })).toBeVisible();
  expect(writes).toEqual([
    ["/api/workspace/members/m-1/", { area_id: null, role: "USER", status: "ACTIVE" }],
    ["/api/workspace/members/", { tenant_id: "tenant-one", external_sub: "s-2", role: "USER", area_id: null }],
  ]);
  expect(errors).toEqual([]);
});

test("admin refuses duplicate submit, preserves conflicts and resets forms across tenants", async ({ page }) => {
  const gate = latch(); let writes = 0;
  const errors = await prepare(page, person(123, true), async (route, path, json) => {
    if (path.endsWith("/areas/") && route.request().method() === "POST") {
      writes++; await gate.promise; await json({ detail: "Recarga las relaciones de la empresa." }, 409); return true;
    }
    return false;
  });
  await page.goto("/admin");
  const name = page.getByLabel("Nombre del área", { exact: true });
  await name.fill("Borrador sintético");
  await name.evaluate((input) => { input.form.requestSubmit(); input.form.requestSubmit(); });
  await expect.poll(() => writes).toBe(1);
  await expect(page.getByLabel("Empresa activa")).toBeDisabled();
  gate.release();
  await expect(page.getByRole("alert")).toContainText("Recarga las relaciones");
  await expect(name).toHaveValue("Borrador sintético");
  await page.getByLabel("Empresa activa").selectOption("tenant-two");
  await expect(name).toHaveValue("");
  expect(errors).toEqual([]);
});

test("folder dialog contains keyboard focus, names its input and restores the trigger", async ({ page }) => {
  const errors = await prepare(page, person(123, true), async (route, path, json) => {
    if (/document-library|\/folders|\/favorites|\/recent|\/assignments|\/notifications|\/search/.test(path)) {
      await json({ items: [], limit: 50, offset: 0, has_more: false, total: 0 }); return true;
    }
    return false;
  });
  await page.goto("/documents");
  const trigger = page.getByRole("button", { name: "Nueva Carpeta", exact: false });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Nueva Carpeta", exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Nombre de carpeta")).toBeVisible();
  await page.keyboard.press("Shift+Tab");
  expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(errors).toEqual([]);
});

test("refresh into another tenant remounts page drafts without mixing local state", async ({ page }) => {
  const old = person(), next = { ...person(), active_tenant_id: "tenant-two",
    tenant_memberships: [{ tenant_id: "tenant-two", tenant_name: "Empresa dos", role: "USER" }] };
  let changed = false;
  const errors = await prepare(page, old, async (route, path, json) => {
    if (path.endsWith("/me/")) { await json(changed ? next : old); return true; }
    if (path.endsWith("/profile/upload") && !changed) { await json({ detail: "expired" }, 401); return true; }
    if (path.endsWith("/profile") || path.endsWith("/profile/upload")) { await json({ user_id: "123", version: 1, additional_info: { full_name: "Nombre guardado" } }); return true; }
    return false;
  }, () => { changed = true; return { access: access(next) }; });
  await page.goto("/profile");
  const name = page.getByLabel("Nombre Completo");
  await expect(name).toHaveValue("Nombre guardado");
  await name.fill("Borrador de otra empresa");
  await page.locator('input[type="file"]').setInputFiles({ name: "synthetic.png", mimeType: "image/png", buffer: Buffer.from("synthetic") });
  await expect.poll(() => changed).toBe(true);
  await expect(name).toHaveValue("Nombre guardado");
  expect(errors).toEqual([]);
});
