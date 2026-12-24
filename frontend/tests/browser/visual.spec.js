import { expect, test } from "@playwright/test";
import { attachApiMocks } from "../../../scripts/screenshots/capture_showcase_local.mjs";

const routes = {
  login: "/login",
  "document-chat": "/",
  "agent-orchestrator": "/",
  documents: "/documents",
  "document-assignments": "/documents/assignments",
  "ai-settings": "/settings/ai",
  "ai-settings-groq": "/settings/ai",
  "knowledge-studio": "/studio",
  "knowledge-studio-study": "/studio?artifact=art-001",
  "audit-logs": "/admin/audit",
  "admin-panel": "/admin",
  profile: "/profile",
  "applications-drive": "/applications",
};

async function selectState(page, name) {
  const button = (name) => page.getByRole("button", { name });
  const summary = (hasText) => page.locator("summary", { hasText });
  if (name === "agent-orchestrator") {
    await button("Code Mode").click();
    await summary("Historial de ejecuciones").click();
    await page
      .locator("button", { hasText: "Comparar cláusulas" })
      .first()
      .click();
    await expect(page.getByLabel("Comentario de aprobación")).toBeVisible();
  } else if (name === "ai-settings-groq") {
    await button("Groq (Nube)").click();
    await summary("Parámetros avanzados").click();
  } else if (name === "knowledge-studio-study") {
    await button("Mostrar respuesta").click();
    await page
      .getByRole("radio", { name: "Reciprocal Rank Fusion (RRF)" })
      .click();
  }
}

for (const theme of ["light", "dark"]) {
  for (const [width, height] of [
    [390, 844],
    [768, 1024],
    [1280, 800],
  ]) {
    test.describe(`${theme} ${width}`, () => {
      test.use({
        viewport: { width, height },
        colorScheme: theme,
        locale: "es-CL",
        timezoneId: "UTC",
        reducedMotion: "reduce",
        deviceScaleFactor: 1,
        actionTimeout: 5000,
      });
      for (const [name, path] of Object.entries(routes)) {
        test(name, async ({ page }, info) => {
          await page.clock.setFixedTime(new Date("2026-12-15T15:00:00Z"));
          await attachApiMocks(page, {
            authenticated: name !== "login",
            theme,
          });
          await page.goto(path, { waitUntil: "networkidle" });
          await expect(page.locator("#root")).toBeVisible();
          expect(new URL(page.url()).pathname).toBe(path.split("?")[0]);
          await selectState(page, name);
          await page.evaluate(() => document.fonts.ready);
          const file = `${name}-${width}-${theme}.png`;
          const options = { animations: "disabled", caret: "hide" };
          if (process.platform === "linux") {
            await expect(page).toHaveScreenshot(file, {
              ...options,
              threshold: 0.1,
              maxDiffPixelRatio: 0.0005,
            });
          } else {
            await page.screenshot({ ...options, path: info.outputPath(file) });
          }
        });
      }
    });
  }
}
