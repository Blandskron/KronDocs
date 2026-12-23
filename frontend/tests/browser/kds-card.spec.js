import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { attachApiMocks } from "../../../scripts/screenshots/capture_showcase_local.mjs";

for (const theme of ["light", "dark"]) {
  for (const route of ["/studio", "/settings/ai"]) {
    test(`Card sin anidar en ${route} (${theme})`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await attachApiMocks(page, { theme });
      await page.goto(route);
      const cards = page.locator(".k-card");
      await expect(cards.first()).toBeVisible();
      expect(await cards.count()).toBeGreaterThan(1);
      // Ni tarjeta dentro de tarjeta ni tarjeta dentro de un enlace.
      await expect(page.locator(".k-card .k-card, a .k-card")).toHaveCount(0);

      const style = await cards.first().evaluate((element) => {
        const s = getComputedStyle(element);
        return {
          radius: s.borderTopLeftRadius,
          padding: s.paddingTop,
          shadow: s.boxShadow,
          border: s.borderTopWidth,
        };
      });
      expect(style).toEqual({
        radius: "12px",
        padding: "24px",
        shadow: "none",
        border: "1px",
      });

      const scan = await new AxeBuilder({ page }).include(".k-card").analyze();
      expect(scan.violations).toEqual([]);
    });
  }
}
