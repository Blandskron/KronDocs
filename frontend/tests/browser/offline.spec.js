import { expect, test } from "@playwright/test";
import { attachApiMocks } from "../../../scripts/screenshots/capture_showcase_local.mjs";

test.use({ serviceWorkers: "block" });

const routes = [
  ["/login", "Iniciar sesión"],
  ["/", "Pregunta documental", "textbox"],
  ["/documents", "Documentos"],
  ["/documents/assignments", "Documentos"],
  ["/settings/ai", "Configuración de IA"],
  ["/studio", "Knowledge Studio"],
  ["/admin/audit", "Auditoría de seguridad"],
  ["/admin", "Administración"],
  ["/applications", "Aplicaciones"],
];

for (const [path, name, role = "heading"] of routes) {
  test(`sin red externa en ${path}`, async ({ page, context, baseURL }) => {
    const origin = new URL(baseURL).origin;
    expect(new URL(origin).hostname).toBe("127.0.0.1");
    const blocked = new Set();
    const fonts = new Set();
    const errors = [];
    let requests = 0;
    await attachApiMocks(page, { authenticated: path !== "/login" });
    // Page routes run before context routes. Guard even mocked API calls.
    const guard = (route) => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.fallback();
      blocked.add(url.origin);
      return route.abort("blockedbyclient");
    };
    await context.route("**/*", guard);
    await page.route("**/*", guard);
    await context.routeWebSocket("**/*", (socket) => {
      const url = new URL(socket.url());
      if (url.origin === origin.replace(/^http/, "ws"))
        return socket.connectToServer();
      blocked.add(url.origin);
      return socket.close();
    });
    context.on("request", (request) => {
      requests++;
      const url = new URL(request.url());
      if (url.origin !== origin) blocked.add(url.origin);
    });
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("response", (response) => {
      if (response.ok() && response.request().resourceType() === "font")
        fonts.add(new URL(response.url()).pathname);
    });
    try {
      await page.goto(path, { waitUntil: "networkidle" });
      await expect(page).toHaveURL(path);
      await expect(
        page.getByRole(role, { name, exact: true }).first(),
      ).toBeVisible();
      const loaded = await page.evaluate(async () => {
        const families = ["Inter", "JetBrains Mono", "Sora", "Source Serif 4"];
        const result = await Promise.all(
          families.map(async (family) => {
            const faces = await document.fonts.load(
              `400 16px "${family}"`,
              "Diseño",
            );
            return faces.some((face) => face.status === "loaded");
          }),
        );
        await document.fonts.ready;
        return result;
      });
      expect(loaded).toEqual([true, true, true, true]);
      expect(fonts.size).toBeGreaterThanOrEqual(4);
      expect(errors).toEqual([]);
    } finally {
      console.log(
        JSON.stringify({
          path,
          requests,
          fonts: [...fonts],
          blocked: [...blocked],
        }),
      );
      expect([...blocked]).toEqual([]);
    }
  });
}
