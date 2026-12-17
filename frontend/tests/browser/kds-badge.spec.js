import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { attachApiMocks } from "../../../scripts/screenshots/capture_showcase_local.mjs";

const statuses = [
  "",
  "success",
  "warning",
  "error",
  "info",
  "accent",
  "ai",
  "verified",
  "pending",
];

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
  test(`Badge: tonos legibles y estado con texto en ${theme}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await attachApiMocks(page, { theme });
    await page.goto("/");
    await expect(page.locator(".sidebar")).toBeVisible();
    await page.evaluate((list) => {
      const section = document.createElement("section");
      section.id = "kds-badge-probes";
      section.innerHTML = list
        .map(
          (status) =>
            `<span class="k-badge"${status ? ` data-status="${status}"` : ""}><span class="badge-icon" aria-hidden="true"><svg width="11" height="11"></svg></span><span>${status || "neutral"}</span></span>`,
        )
        .join(" ");
      document.body.append(section);
    }, statuses);

    const badges = page.locator("#kds-badge-probes .k-badge");
    await expect(badges).toHaveCount(statuses.length);
    for (const [index, status] of statuses.entries()) {
      const badge = badges.nth(index);
      // El estado se nombra con texto; el icono es decorativo.
      await expect(badge).toHaveText(status || "neutral");
      const colors = await badge.evaluate((element) => {
        const style = getComputedStyle(element);
        const probe = document.createElement("i");
        const resolve = (value) => {
          probe.style.color = value;
          document.body.append(probe);
          const resolved = getComputedStyle(probe).color;
          probe.remove();
          return resolved;
        };
        return {
          text: resolve(style.color),
          background: resolve(style.backgroundColor),
          display: style.display,
        };
      });
      expect(colors.display).toBe("inline-flex");
      expect(
        contrast(colors.text, colors.background),
        `${status || "neutral"} en ${theme}`,
      ).toBeGreaterThanOrEqual(4.5);
    }

    const scan = await new AxeBuilder({ page })
      .include("#kds-badge-probes")
      .analyze();
    expect(scan.violations).toEqual([]);
  });
}
