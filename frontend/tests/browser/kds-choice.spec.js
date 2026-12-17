import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { attachApiMocks } from "../../../scripts/screenshots/capture_showcase_local.mjs";

// Marcado equivalente al de Select, Checkbox, Switch y RadioGroup (ver kds-choice.test.js).
const probes = `
  <label for="probe-select">Visibilidad</label>
  <select id="probe-select" class="k-input"><option>Privada</option><option>Equipo</option></select>
  <label class="k-choice"><input type="checkbox" class="k-check" checked><span>Favorito</span></label>
  <label class="k-choice"><input type="checkbox" role="switch" data-switch="" class="k-check"><span>Avisos por correo</span></label>
  <fieldset class="k-choice-group"><legend>Proveedor</legend>
    <label class="k-choice"><input type="radio" class="k-check" name="probe-provider" value="groq" checked><span>Groq</span></label>
    <label class="k-choice"><input type="radio" class="k-check" name="probe-provider" value="otro" disabled><span>Otro</span></label>
    <label class="k-choice"><input type="radio" class="k-check" name="probe-provider" value="ollama"><span>Ollama</span></label>
  </fieldset>
  <button type="button">Después</button>`;

function contrast(a, b) {
  const lum = (color) => {
    // rgb() usa 0–255; color(srgb …) usa 0–1.
    const scale = color.startsWith("color(") ? 1 : 255;
    const [r, g, b] = color
      .match(/[\d.]+/g)
      .slice(0, 3)
      .map(Number);
    const c = [r, g, b].map((v) => {
      const s = v / scale;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

for (const theme of ["light", "dark"]) {
  test(`Select, Checkbox, Switch y radios en ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await attachApiMocks(page, { theme });
    await page.goto("/");
    await expect(page.locator(".sidebar")).toBeVisible();
    await page.evaluate((html) => {
      const section = document.createElement("section");
      section.id = "kds-choice-probes";
      section.innerHTML = html;
      document.body.append(section);
    }, probes);

    const select = page.getByLabel("Visibilidad");
    await expect(select).toHaveCSS("min-height", "44px");
    await expect(select).toHaveCSS(
      "color-scheme",
      theme === "dark" ? "dark" : "light",
    );

    // Radios: Tab entra en la opción marcada y las flechas saltan la deshabilitada.
    const groq = page.getByRole("radio", { name: "Groq" });
    const ollama = page.getByRole("radio", { name: "Ollama" });
    await groq.focus();
    await page.keyboard.press("ArrowDown");
    await expect(ollama).toBeFocused();
    await expect(ollama).toBeChecked();
    await page.keyboard.press("ArrowUp");
    await expect(groq).toBeChecked();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Después" })).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(groq).toBeFocused();

    // Switch: Espacio cambia el estado anunciado.
    const toggle = page.getByRole("switch", { name: "Avisos por correo" });
    await toggle.focus();
    await expect(toggle).not.toBeChecked();
    const off = await toggle.evaluate((element) => {
      const style = getComputedStyle(element);
      const parent = getComputedStyle(document.body).backgroundColor;
      return {
        border: style.borderTopColor,
        track: style.backgroundColor,
        thumb: style.getPropertyValue("--k-switch-thumb"),
        page: parent,
      };
    });
    await page.keyboard.press("Space");
    await expect(toggle).toBeChecked();
    const on = await toggle.evaluate((element) => {
      const style = getComputedStyle(element);
      return { track: style.backgroundColor };
    });
    const thumbOn = await toggle.evaluate((element) =>
      getComputedStyle(element).getPropertyValue("--k-switch-thumb").trim(),
    );
    // Los tokens llegan como valores CSS; se resuelven con un elemento auxiliar.
    const resolve = (value) =>
      page.evaluate((color) => {
        const probe = document.createElement("i");
        probe.style.color = color;
        document.body.append(probe);
        const resolved = getComputedStyle(probe).color;
        probe.remove();
        return resolved;
      }, value);
    expect(contrast(off.border, off.page)).toBeGreaterThanOrEqual(3);
    expect(
      contrast(await resolve(off.thumb.trim()), off.track),
    ).toBeGreaterThanOrEqual(3);
    expect(contrast(await resolve(thumbOn), on.track)).toBeGreaterThanOrEqual(
      3,
    );

    // Indicador de la casilla marcada frente al fondo.
    const accent = await page
      .getByRole("checkbox", { name: "Favorito" })
      .evaluate((element) => getComputedStyle(element).accentColor);
    const background = await page.evaluate(
      () => getComputedStyle(document.body).backgroundColor,
    );
    expect(contrast(await resolve(accent), background)).toBeGreaterThanOrEqual(
      3,
    );

    const scan = await new AxeBuilder({ page })
      .include("#kds-choice-probes")
      .analyze();
    expect(scan.violations).toEqual([]);
  });
}
