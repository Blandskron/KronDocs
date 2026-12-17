import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { normalizeAuthUser } from "../../src/entities/auth/model/auth.user.ts";

const identity = {
  id: 123,
  username: "ana.martinez",
  display_name: "Ana Martínez",
  is_superuser: true,
  active_tenant_id: "tenant-demo",
  active_role: "TENANT_ADMIN",
  active_permissions: ["*"],
  tenant_memberships: [
    {
      tenant_id: "tenant-demo",
      tenant_name: "Empresa de prueba",
      role: "TENANT_ADMIN",
      permissions: ["*"],
    },
  ],
};

async function setupKronDocsMocks(page, { theme = null } = {}) {
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));

  await page.addInitScript(
    ({ user, raw, initialTheme }) => {
      const names = [
        "AUTH",
        "PROFILE",
        "RAG_CHAT",
        "RAG_DOCUMENT",
        "DOCUMENT_SEARCH",
        "DOCUMENT_ACCESS",
        "DOCUMENT_LIBRARY",
        "DOCUMENT_TRANSFER",
        "DOCUMENT_EXPORT",
        "GOOGLE_DRIVE_IMPORT",
        "CONVERSATION",
        "KNOWLEDGE_STUDIO",
        "AGENT_ORCHESTRATOR",
      ];
      window.__BLANDSKRON_CONFIG__ = Object.fromEntries(
        names.map((name) => [
          `VITE_${name}_BASE_URL`,
          `${location.origin}/test-api`,
        ]),
      );
      if (initialTheme) {
        localStorage.setItem("krondocs:theme", initialTheme);
      } else {
        localStorage.removeItem("krondocs:theme");
        localStorage.removeItem("blandskron:theme");
      }
      localStorage.setItem(
        "blandskron.auth",
        JSON.stringify({
          user,
          access: `synthetic.${btoa(JSON.stringify(raw))}.synthetic`,
          refresh: "synthetic-refresh",
          username: "ana.martinez",
          sessionId: "11111111-1111-1111-1111-111111111111",
        }),
      );
    },
    { user: normalizeAuthUser(identity), raw: identity, initialTheme: theme },
  );

  await page.route("**/test-api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const json = (body) => route.fulfill({ json: body });
    const pageOf = (items) => ({
      items,
      limit: 50,
      offset: 0,
      has_more: false,
    });
    if (path.endsWith("/me/")) return json(identity);
    if (path.endsWith("/profile"))
      return json({
        profile_id: "profile-demo",
        user_id: "123",
        version: 1,
        email: "ana@example.com",
        phone_number: null,
        profile_picture_url: null,
        additional_info: { full_name: "Ana Martínez" },
      });
    if (path.endsWith("/conversations")) {
      return json([
        {
          conversation_id: "conv-1",
          title: "Consulta normativa",
        },
      ]);
    }
    if (path.endsWith("/messages")) {
      return json([
        {
          message_id: "m-1",
          role: "user",
          content: "¿Cuál es la vigencia?",
        },
        {
          message_id: "m-2",
          role: "assistant",
          content: "La vigencia es hasta **2027-06-30** [Fuente 1].",
          sources: [
            {
              document_id: "doc-1",
              filename: "Contrato.pdf",
              chunk_index: 0,
              similarity: 0.95,
              content: "Vigencia hasta 2027-06-30.",
            },
          ],
        },
      ]);
    }
    if (path.includes("/conversations/") && path.endsWith("/documents")) {
      return json({ document_ids: [] });
    }
    if (path.endsWith("/agents/capabilities")) {
      return json({
        agents_enabled: true,
        code_mode_enabled: true,
        templates: [],
      });
    }
    if (path.endsWith("/agents/runs")) return json({ items: [] });
    if (path.endsWith("/agents/quota"))
      return json({ tokens_used: 0, tokens_limit: 10000 });
    if (path.endsWith("/documents/search"))
      return json({ items: [], total: 0, limit: 20, offset: 0 });
    if (
      [
        "/library/recent",
        "/library/favorites",
        "/folders",
        "/transfers",
        "/documents/assigned-to-me",
        "/documents/managed-by-me",
        "/documents/notifications",
      ].some((suffix) => path.endsWith(suffix))
    ) {
      return json(pageOf([]));
    }
    if (path.endsWith("/library/markers")) return json([]);
    if (path.endsWith("/google-drive/connection"))
      return json({ connected: false, enabled: false, version: 0 });
    return json({});
  });

  return errors;
}

test("KronDocs follows a dark system by default, loads SVG brand isotipo, switches themes, and supports editorial reading mode", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  const errors = await setupKronDocsMocks(page, { theme: null });
  await page.goto("/");

  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("html")).toHaveAttribute(
    "data-theme-preference",
    "system",
  );
  await expect(page).toHaveTitle(/KronDocs$/);

  const brandLoaded = await page
    .locator(".sidebar .brand-symbol-img")
    .evaluate((img) => img.complete && img.naturalWidth > 0);
  expect(brandLoaded).toBe(true);

  const editorialBtn = page.getByRole("button", { name: "Lectura" });
  await expect(editorialBtn).toBeVisible();
  await editorialBtn.click();
  await expect(editorialBtn).toHaveAttribute("aria-pressed", "true");
  const reading = page.locator(".message-text.reading-mode-serif");
  await expect(reading).toBeVisible();
  await expect(reading).toHaveCSS("font-family", /Source Serif 4/);
  await expect(reading).toHaveCSS("font-size", "15.5px");
  await expect(reading).toHaveCSS("line-height", "27.59px");

  await page.getByRole("button", { name: "Claro", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

  await page.getByRole("button", { name: "Sistema", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute(
    "data-theme-preference",
    "system",
  );
  // The group background changes immediately, so its controls must not fade across palettes.
  const transitions = await page
    .locator(".theme-switcher-btn")
    .evaluateAll((buttons) =>
      buttons.map((button) =>
        getComputedStyle(button).transitionProperty.split(/,\s*/),
      ),
    );
  expect(transitions.length).toBeGreaterThanOrEqual(3);
  for (const properties of transitions) {
    for (const property of ["all", "color", "background", "background-color"]) {
      expect(properties).not.toContain(property);
    }
  }
  // Allow theme color transitions to settle before axe-core contrast scan.
  await page.waitForTimeout(260);

  const axe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(axe.violations).toEqual([]);
  expect(errors).toEqual([]);
});

test("Document assignments view passes WCAG 2.2 AA in dark mode", async ({
  page,
}) => {
  const errors = await setupKronDocsMocks(page, { theme: "dark" });
  await page.goto("/documents/assignments");
  await expect(page.locator("main")).toBeVisible();
  const axe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(axe.violations).toEqual([]);
  expect(errors).toEqual([]);
});

test("received assignments retry the failed page without reporting a false empty state", async ({
  page,
}) => {
  const errors = await setupKronDocsMocks(page, { theme: "light" });
  const offsets = [];
  await page.route("**/documents/assigned-to-me?*", async (route) => {
    const offset = Number(
      new URL(route.request().url()).searchParams.get("offset"),
    );
    offsets.push(offset);
    if (offsets.length === 1 || offsets.length === 3)
      return route.fulfill({ status: 503, json: { detail: "Unavailable" } });
    return route.fulfill({
      json: {
        items: [
          {
            assignment_id: "test-" + offset,
            document_id: "sample-" + offset,
            status: "PENDING",
          },
        ],
        limit: 50,
        offset,
        has_more: offset === 0,
      },
    });
  });
  await page.goto("/documents/assignments");
  const retry = page.getByRole("button", { name: "Reintentar", exact: true });
  await expect(retry).toBeVisible();
  await expect(page.getByText("No tienes documentos asignados.")).toHaveCount(
    0,
  );
  await retry.press("Enter");
  await page.getByRole("button", { name: "Cargar más", exact: true }).click();
  await expect(retry).toBeVisible();
  await expect(page.getByText("Documento sample-0")).toBeVisible();
  await retry.click();
  await expect(page.getByText("Documento sample-1")).toBeVisible();
  expect(offsets).toEqual([0, 0, 1, 1]);
  expect(errors).toEqual([]);
});

test("managed assignments retry an unavailable inbox", async ({ page }) => {
  const errors = await setupKronDocsMocks(page, { theme: "light" });
  let failed = true;
  await page.route("**/documents/managed-by-me?*", (route) =>
    failed
      ? route.fulfill({ status: 503, json: { detail: "Unavailable" } })
      : route.fallback(),
  );
  await page.goto("/documents/managed");
  const retry = page.getByRole("button", { name: "Reintentar", exact: true });
  await expect(retry).toBeVisible();
  const empty = page.getByText("Aun no gestionas asignaciones.");
  await expect(empty).toHaveCount(0);
  failed = false;
  await retry.click();
  await expect(empty).toBeVisible();
  expect(errors).toEqual([]);
});

test("notification inbox distinguishes failure from no results", async ({
  page,
}) => {
  const errors = await setupKronDocsMocks(page, { theme: "dark" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route(
    "**/documents/notifications?*",
    (route) => route.fulfill({ status: 503, json: { detail: "Unavailable" } }),
    { times: 1 },
  );
  await page.goto("/documents/notifications");
  const retry = page.getByRole("button", { name: "Reintentar", exact: true });
  await expect(retry).toBeVisible();
  const empty = page.getByText("No tienes notificaciones.");
  await expect(empty).toHaveCount(0);
  await retry.click();
  await expect(empty).toBeVisible();
  expect(errors).toEqual([]);
});

test("workflow reason requires explicit input", async ({ page }) => {
  const errors = await setupKronDocsMocks(page, { theme: "light" });
  let sent = null;
  const row = { assignment_id: "task", document_id: "demo", status: "VIEWED" };
  await page.route("**/documents/assigned-to-me?*", (route) =>
    route.fulfill({
      json: { items: [row], offset: 0, limit: 50, has_more: false },
    }),
  );
  let attempts = 0;
  await page.route("**/documents/assignments/task/reject", (route) => {
    if (++attempts === 1)
      return route.fulfill({ status: 503, json: { detail: "Unavailable" } });
    sent = route.request().postDataJSON();
    row.status = "REJECTED";
    return route.fulfill({ json: row });
  });
  await page.goto("/documents/assignments");
  await page.getByRole("button", { name: "Rechazar", exact: true }).click();
  const dialog = page.getByRole("dialog");
  const confirm = dialog.getByRole("button", { name: "Confirmar" });
  await expect(confirm).toBeDisabled();
  await dialog.getByRole("textbox").fill("  Prueba local  ");
  await confirm.click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(dialog.getByRole("textbox")).toHaveValue("  Prueba local  ");
  await confirm.click();
  await expect(dialog).toHaveCount(0);
  expect(sent).toEqual({ reason: "Prueba local" });
  expect(errors).toEqual([]);
});

test("workflow signature_value requires explicit input", async ({ page }) => {
  const errors = await setupKronDocsMocks(page, { theme: "light" });
  let sent = null;
  const row = {
    assignment_id: "task",
    document_id: "demo",
    status: "ACCEPTED",
  };
  await page.route("**/documents/assigned-to-me?*", (route) =>
    route.fulfill({
      json: { items: [row], offset: 0, limit: 50, has_more: false },
    }),
  );
  await page.route("**/documents/assignments/task/sign", (route) => {
    sent = route.request().postDataJSON();
    row.status = "SIGNED";
    return route.fulfill({ json: row });
  });
  await page.goto("/documents/assignments");
  await page.getByRole("button", { name: "Firmar", exact: true }).click();
  const dialog = page.getByRole("dialog");
  const confirm = dialog.getByRole("button", { name: "Confirmar" });
  await expect(confirm).toBeDisabled();
  await dialog.getByRole("textbox").fill("  Prueba local  ");
  await confirm.click();
  await expect(dialog).toHaveCount(0);
  expect(sent).toEqual({ signature_value: "Prueba local" });
  expect(errors).toEqual([]);
});

test("library folders retry without an incorrect empty message", async ({
  page,
}) => {
  const errors = await setupKronDocsMocks(page, { theme: "dark" });
  await page.setViewportSize({ width: 390, height: 844 });
  let available = false;
  await page.route("**/api/v1/folders?*", (route) =>
    available
      ? route.fallback()
      : route.fulfill({ status: 503, json: { detail: "Unavailable" } }),
  );
  await page.goto("/documents/folders");
  const retry = page.getByRole("button", { name: "Reintentar", exact: true });
  await expect(retry).toBeVisible();
  const empty = page.getByText("Aún no tienes carpetas creadas.");
  await expect(empty).toHaveCount(0);
  available = true;
  await retry.press("Enter");
  await expect(empty).toBeVisible();
  expect(errors).toEqual([]);
});

test("KDS loads Latin fonts once and keeps extended glyphs local", async ({
  page,
}) => {
  await setupKronDocsMocks(page, { theme: "light" });
  const fonts = [];
  page.on("response", (response) => {
    if (response.request().resourceType() === "font" && response.ok())
      fonts.push(new URL(response.url()).pathname);
  });
  await page.goto("/");
  await expect(page.locator(".sidebar .brand-symbol-img")).toBeVisible();
  async function loadSample(sample) {
    return page.evaluate(async (text) => {
      const families = await Promise.all(
        ["Inter", "JetBrains Mono"].map(async (family) => {
          const faces = await document.fonts.load(
            '400 16px "' + family + '"',
            text,
          );
          return faces.some(
            (face) =>
              face.family.replaceAll('"', "") === family &&
              face.status === "loaded",
          );
        }),
      );
      await document.fonts.ready;
      return families;
    }, sample);
  }
  expect(await loadSample("Diseño y documentación")).toEqual([true, true]);
  for (const family of ["inter", "jetbrains-mono"]) {
    expect(
      fonts.filter((path) => path.startsWith("/assets/" + family + "-")),
    ).toHaveLength(1);
  }
  expect(await loadSample("ŁąŽŠĐŞİŐčř")).toEqual([true, true]);
  expect(fonts).toContain("/fonts/inter-variable.woff2");
  expect(fonts).toContain("/fonts/jetbrains-mono-latin-ext.woff2");
});

for (const theme of ["light", "dark"]) {
  test(
    "KDS semantic text and borders meet contrast thresholds in " + theme,
    async ({ page }) => {
      await setupKronDocsMocks(page, { theme });
      await page.goto("/");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      const roles = [
        "success",
        "danger",
        "warning",
        "info",
        "ai-generated",
        "verified-source",
        "pending",
      ];
      const pairs = roles.flatMap((role) => [
        [role, role + "-subtle"],
        [role, "surface"],
        [role + "-border", role + "-subtle"],
      ]);
      const ratios = await page.evaluate((roles) => {
        const c = document.createElement("canvas").getContext("2d");
        function lum(role) {
          const val = getComputedStyle(document.documentElement)
            .getPropertyValue("--" + role)
            .trim();
          if (!val || !CSS.supports("color", val)) throw Error(role);
          c.fillStyle = val;
          c.fillRect(0, 0, 1, 1);
          const rgb = c.getImageData(0, 0, 1, 1).data;
          return [0.2126, 0.7152, 0.0722].reduce((v, k, i) => {
            const x = rgb[i] / 255;
            return (
              v + k * (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)
            );
          }, 0.05);
        }
        return roles.map(([fg, bg]) => {
          const a = lum(fg),
            b = lum(bg);
          return Math.max(a / b, b / a);
        });
      }, pairs);
      for (const [index, ratio] of ratios.entries()) {
        expect(ratio, pairs[index].join(" on ")).toBeGreaterThanOrEqual(
          index % 3 === 2 ? 3 : 4.5,
        );
      }
    },
  );
}

test("KDS preserves spacing and respects reduced motion", async ({ page }) => {
  await setupKronDocsMocks(page, { theme: "dark" });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const metrics = await page.evaluate(() => {
    const root = document.documentElement;
    const style = getComputedStyle(root);
    const probe = document.createElement("div");
    root.append(probe);
    try {
      const spacing = [1, 2, 3, 4, 5, 6, 8, 10, 12, 16].map((step) => {
        probe.style.width = "var(--space-" + step + ")";
        return probe.getBoundingClientRect().width;
      });
      const radii = ["xs", "sm", "md", "lg", "xl"].map((size) =>
        style.getPropertyValue("--radius-" + size).trim(),
      );
      return { spacing, radii };
    } finally {
      probe.remove();
    }
  });
  expect(metrics.spacing).toEqual([4, 8, 12, 16, 20, 24, 32, 40, 48, 64]);
  expect(metrics.radii).toEqual(Array(5).fill("8px"));
  // CSS minifiers may serialize 160ms as .16s. Compare the durations in milliseconds.
  const durations = () =>
    page.evaluate(() => {
      const style = getComputedStyle(document.documentElement);
      return ["--duration", "--duration-fast", "--duration-slow"].map(
        (name) =>
          CSSNumericValue.parse(style.getPropertyValue(name).trim()).to("ms")
            .value,
      );
    });
  expect(await durations()).toEqual([160, 160, 160]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(durations).toEqual([0, 0, 0]);
});

test("saved dark palette is present before React loads on reload", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await setupKronDocsMocks(page, { theme: "dark" });
  await page.goto("/");
  await expect(page.locator(".sidebar .brand-symbol-img")).toBeVisible();
  await page.route("**/assets/*.js", (route) => route.abort());
  await page.reload();
  await expect(page.locator("#root")).toBeEmpty();
  const root = page.locator("html.kron[data-brand=krondocs]");
  await expect(root).toHaveAttribute("data-theme", "dark");
  await expect(root).toHaveCSS("color-scheme", "dark");
  await expect(root).toHaveCSS("background-color", "rgb(13, 13, 13)");
});

test("system preference follows live palette changes", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await setupKronDocsMocks(page);
  await page.goto("/");
  await expect(page.locator(".sidebar .brand-symbol-img")).toBeVisible();
  const root = page.locator("html");
  await expect(root).toHaveAttribute("data-theme", "light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(root).toHaveAttribute("data-theme", "dark");
  await expect(root).toHaveAttribute("data-theme-preference", "system");
});

for (const theme of ["light", "dark"]) {
  test(
    "KDS uses neutral surfaces and primary actions in " + theme,
    async ({ page }) => {
      await setupKronDocsMocks(page, { theme });
      await page.goto("/");
      const white = "rgb(255, 255, 255)";
      const black = "rgb(0, 0, 0)";
      for (const selector of [".sidebar-new-chat", ".send-button"]) {
        const button = page.locator(selector);
        await expect(button).toBeVisible();
        await expect(button).toHaveCSS(
          "background-color",
          theme === "light" ? black : white,
        );
        await expect(button).toHaveCSS(
          "color",
          theme === "light" ? white : black,
        );
      }
      for (const selector of [
        "body",
        ".sidebar",
        ".app-shell > main",
        ".composer-box",
      ]) {
        const el = page.locator(selector);
        await expect(el).toHaveCSS("backdrop-filter", "none");
        await expect(el).toHaveCSS("background-image", "none");
        const channels = await el.evaluate((node) =>
          getComputedStyle(node).backgroundColor.match(/\d+/g),
        );
        expect(channels).toHaveLength(3);
        expect(new Set(channels).size).toBe(1);
      }
    },
  );
}

for (const [stored, density, size] of [
  ["compact", "compact", "36px"],
  ["default", "default", "44px"],
  ["comfortable", "comfortable", "52px"],
  ["unsupported", "default", "44px"],
]) {
  test(
    "KDS density survives a theme change and reload from " + stored,
    async ({ page }) => {
      await setupKronDocsMocks(page);
      await page.goto("/");
      const root = page.locator("html");
      await expect(page.locator(".sidebar .brand-symbol-img")).toBeVisible();
      await page.evaluate(
        (value) => localStorage.setItem("krondocs:density", value),
        stored,
      );
      await page.reload();
      await expect(page.locator(".sidebar .brand-symbol-img")).toBeVisible();
      await expect(root).toHaveAttribute("data-density", density);
      await expect(root).toHaveCSS("--kron-size", size);
      await page.getByRole("button", { name: "Oscuro", exact: true }).click();
      await expect(root).toHaveAttribute("data-theme", "dark");
      expect(
        await page.evaluate(() => localStorage.getItem("krondocs:density")),
      ).toBe(density);
      await page.reload();
      await expect(root).toHaveAttribute("data-density", density);
      await expect(root).toHaveCSS("--kron-size", size);
    },
  );
}
