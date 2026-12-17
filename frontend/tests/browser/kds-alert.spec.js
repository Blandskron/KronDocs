import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { attachApiMocks } from "../../../scripts/screenshots/capture_showcase_local.mjs";

const statuses = ["info", "success", "warning", "error"];

function contrast(a, b) {
  const lum = (color) => {
    const scale = color.startsWith("color(") ? 1 : 255;
    const c = color
      .match(/[\d.]+/g)
      .slice(0, 3)
      .map(Number)
      .map((v) => {
        const s = v / scale;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

for (const theme of ["light", "dark"]) {
  test(`InlineAlert: tono, texto legible y axe en ${theme}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await attachApiMocks(page, { theme });
    await page.goto("/");
    await expect(page.locator(".sidebar")).toBeVisible();
    await page.evaluate((list) => {
      const section = document.createElement("section");
      section.id = "kds-alert-probes";
      section.innerHTML = list
        .map(
          (status) =>
            `<div role="status" data-status="${status}" class="k-alert"><div class="alert-body"><strong class="alert-title">Título ${status}</strong>Mensaje ${status}</div><div class="alert-action"><button type="button" class="k-button" data-variant="quiet">Cerrar</button></div></div>`,
        )
        .join("");
      document.body.append(section);
    }, statuses);

    for (const status of statuses) {
      const alert = page.locator(`#kds-alert-probes [data-status="${status}"]`);
      const colors = await alert.evaluate((element) => {
        const probe = document.createElement("i");
        const resolve = (value) => {
          probe.style.color = value;
          document.body.append(probe);
          const resolved = getComputedStyle(probe).color;
          probe.remove();
          return resolved;
        };
        const style = getComputedStyle(element);
        return {
          background: resolve(style.backgroundColor),
          accent: resolve(style.borderInlineStartColor),
          accentWidth: style.borderInlineStartWidth,
          body: resolve(
            getComputedStyle(element.querySelector(".alert-body")).color,
          ),
          title: resolve(
            getComputedStyle(element.querySelector(".alert-title")).color,
          ),
          page: resolve(getComputedStyle(document.body).backgroundColor),
        };
      });
      expect(colors.accentWidth).toBe("4px");
      expect(contrast(colors.body, colors.background)).toBeGreaterThanOrEqual(
        4.5,
      );
      expect(
        contrast(colors.title, colors.background),
        `${status} en ${theme}`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colors.accent, colors.page)).toBeGreaterThanOrEqual(3);
    }

    const scan = await new AxeBuilder({ page })
      .include("#kds-alert-probes")
      .analyze();
    expect(scan.violations).toEqual([]);
  });
}
