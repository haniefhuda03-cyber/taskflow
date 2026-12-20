import { expect, test, type Locator } from "@playwright/test";
import { randomUUID } from "node:crypto";

const origin = "http://localhost:3120";
test.use({
  channel: async ({ browserName }, use) => use(browserName === "chromium" ? "chrome" : undefined),
  baseURL: origin,
  viewport: { width: 1440, height: 900 },
});

// Composite the flat backgrounds of these controls, including translucent tints
// and CSS color-mix() values. The video and other image backgrounds are excluded.
async function sample(locator: Locator, outline = false) {
  return locator.evaluate((element, outline) => {
    const ctx = document.createElement("canvas").getContext("2d")!;
    const css = getComputedStyle(element);
    const chain: Element[] = [];
    for (let el: Element | null = element; el; el = el.parentElement) chain.unshift(el);
    const pixel = (color: string) => {
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
    };
    pixel("white");
    for (const parent of chain) {
      if (outline && parent === element) break;
      pixel(getComputedStyle(parent).backgroundColor);
    }
    const brightness = Number(css.filter.match(/brightness\(([\d.]+)\)/)?.[1] ?? 1);
    const rgb = () => Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3),
      v => Math.min(255, Math.round(v * brightness)));
    const bg = rgb();
    pixel(outline ? css.outlineColor : css.color);
    const fg = rgb();
    const luminance = (color: number[]) => color.reduce((sum, value, i) => {
      const n = value / 255;
      return sum + [0.2126, 0.7152, 0.0722][i] *
        (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4);
    }, 0);
    const a = luminance(fg), b = luminance(bg);
    const hex = (color: number[]) => "#" + color.map(c => c.toString(16).padStart(2, "0")).join("");
    const { width, height } = element.getBoundingClientRect();
    return { fg: hex(fg), bg: hex(bg), ratio: (Math.max(a,b)+0.05)/(Math.min(a,b)+0.05),
      border: css.borderColor, shadow: css.boxShadow, decoration: css.textDecorationLine, width, height, font: css.fontFamily };
  }, outline);
}

for (const theme of ["dark", "light"]) {
  test(theme + " theme: hover, press, focus, menu selection and persisted task", async ({ page }, info) => {
    test.setTimeout(90000);
    page.setDefaultTimeout(8000);
    const results: Record<string, Awaited<ReturnType<typeof sample>>> = {};
    const check = async (locator: Locator, label: string, minimum = 4.5) => {
      const state = await sample(locator);
      results[label] = state;
      expect.soft(state.ratio, theme + " " + label + " " + state.fg + " on " + state.bg)
        .toBeGreaterThanOrEqual(minimum);
      expect.soft(state.font).toContain("Inter");
      return state;
    };
    const hover = async (locator: Locator, label: string, minimum = 4.5, press = false) => {
      await locator.scrollIntoViewIfNeeded();
      await page.mouse.move(1, 1);
      await page.waitForTimeout(240);
      const normal = await check(locator, label, minimum);
      await locator.hover();
      await page.waitForTimeout(240);
      const over = await check(locator, label + " hover", minimum);
      expect.soft([over.width, over.height], label + " size").toEqual([normal.width, normal.height]);
      expect.soft(over, label + " hover feedback").not.toEqual(normal);
      if (!press) return;
      await page.mouse.down();
      try {
        const down = await check(locator, label + " pressed", minimum);
        expect.soft(new Set([normal.bg, over.bg, down.bg]).size, label + " distinct fills").toBe(3);
        expect.soft(down.shadow, label + " pressed shadow").not.toEqual(over.shadow);
        expect.soft([down.width, down.height], label + " pressed size").toEqual([normal.width, normal.height]);
      } finally {
        // Release outside the button so destructive actions aren't committed.
        await page.mouse.move(1, 1);
        await page.mouse.up();
      }
    };
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const neutral = async (locator: Locator) => {
      await page.mouse.move(1, 1);
      const normal = await sample(locator);
      await locator.hover();
      await page.waitForTimeout(200);
      expect(await sample(locator)).toEqual(normal);
      await page.mouse.down();
      try {
        expect(await sample(locator)).toEqual(normal);
      } finally {
        await page.mouse.move(1, 1);
        await page.mouse.up();
      }
    };
    await page.goto("/");
    await expect(button("Sign in")).toBeVisible();
    if (await page.locator("html").getAttribute("data-theme") !== theme)
      await button("Switch to " + theme + " theme").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await page.evaluate(() => document.fonts.ready);
    await hover(button("Sign in"), "sign in", 4.5, true);
    await hover(button("Create account"), "create account", 4.5, true);
    const post = async (path: string, data: object) => {
      const response = await page.request.post("/api/v1/" + path, { data, headers: { Origin: origin } });
      expect(response.ok(), path + " HTTP " + response.status()).toBeTruthy();
    };
    await post("auth/sign-up/email", { name: "Theme QA", email: randomUUID() + "@example.invalid", password: randomUUID() });
    await post("me/tasks", { title: "Inspect palette", priority: "HIGH", dueDate: new Date(Date.now()+86400000).toISOString() });
    await page.reload();
    await hover(page.locator(".task-deadline").first(), "deadline", 4.5, true);
    await hover(page.locator('.tf-rail a[href="/personal"]'), "sidebar", 4.5, true);
    const utilities = page.getByRole("group", { name: "Preferences and notifications" });
    await expect(utilities).toBeVisible();
    await expect(utilities).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    const icons = utilities.locator(":scope > :is(button,a)");
    await expect(icons).toHaveCount(3);
    for (const icon of await icons.all()) {
      await expect(icon).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      const box = await icon.boundingBox();
      expect(box!.width).toEqual(box!.height);
    }
    await hover(utilities.getByRole("button", { name: "Accessibility" }), "accessibility", 3, true);
    await hover(utilities.getByRole("button", { name: "Toggle theme" }), "theme", 3, true);
    await hover(utilities.getByRole("link", { name: /Notifications/ }), "notifications", 3, true);
    for (const label of ["accessibility", "theme", "notifications"]) {
      expect(results[label + " hover"].bg).toBe(results["sign in hover"].bg);
    }
    const logo = page.locator(".tf-bar .brand-toggle");
    const wordmark = await sample(logo.locator(".brand-name"));
    await neutral(logo);
    await logo.hover();
    expect(await sample(logo.locator(".brand-name"))).toEqual(wordmark);
    await neutral(page.locator('.tf-bar a[href="/profile"]'));
    await hover(button("Sign out"), "sign out", 4.5, true);
    await page.goto("/profile");
    const deletion = page.locator(".tf-deletion");
    const toggle = deletion.getByRole("button", { name: "Delete my account", exact: true });
    const indicator = toggle.locator(".tf-disclosure-chevron");
    await expect(deletion.locator("summary")).toHaveCount(0);
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(deletion.locator("form")).toBeHidden();
    await hover(toggle, "delete account disclosure");
    expect(results["delete account disclosure hover"].shadow).toBe("none");
    const corners = await toggle.evaluate(el => [el, el.parentElement!].map(node =>
      parseFloat(getComputedStyle(node).borderTopLeftRadius)));
    expect(corners[0]).toBeGreaterThan(0);
    expect(Math.abs(corners[0] - corners[1])).toBeLessThanOrEqual(1);
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(toggle).toHaveCSS("outline-style", "none");
    await expect(indicator).toHaveCSS("outline-style", "none");
    await expect(deletion.locator("form")).toBeVisible();
    await toggle.click();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(toggle).toBeFocused();
    await expect(indicator).toHaveCSS("outline-style", "solid");
    await expect(indicator).toHaveCSS("border-radius", "50%");
    expect((await sample(indicator, true)).ratio).toBeGreaterThanOrEqual(3);
    await page.keyboard.press("Enter");
    await expect(deletion.locator("form")).toBeVisible();
    await page.keyboard.press("Space");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(deletion.locator("form")).toBeHidden();
    await page.goto("/personal");
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await hover(button("New task"), "primary", 4.5, true);
    await hover(page.locator("tbody tr").first(), "table row");
    await check(page.locator("tbody .tf-pill").first(), "status");
    await hover(button("Inspect palette"), "table link", 4.5, true);
    await hover(button("Delete Inspect palette"), "delete icon", 3, true);
    for (const state of [" hover", " pressed"]) {
      expect(results["sign out" + state].bg).toBe(results["delete icon" + state].bg);
      expect(results["sign out" + state].bg).not.toBe(results["sidebar" + state].bg);
    }
    await button("Delete Inspect palette").click();
    await hover(button("Move to trash"), "confirm delete", 4.5, true);
    await hover(button("Cancel"), "secondary", 4.5, true);
    await button("Cancel").click();
    await button("Inspect palette").click();
    const trigger = page.getByRole("dialog").getByRole("combobox", { name: /Priority/ });
    await hover(trigger, "dropdown");
    await trigger.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveCSS("outline-style", "solid");
    results["keyboard focus"] = await sample(trigger, true);
    expect.soft(results["keyboard focus"].ratio).toBeGreaterThanOrEqual(3);
    const rect = await trigger.boundingBox();
    await trigger.press("Enter");
    const selected = page.getByRole("option", { name: "High" });
    await expect(selected).toBeFocused();
    await check(selected, "selected option");
    const medium = page.getByRole("option", { name: "Medium" });
    await hover(medium, "menu option");
    const menu = await page.getByRole("listbox").boundingBox();
    expect(Math.abs(menu!.x - rect!.x)).toBeLessThanOrEqual(1);
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await page.keyboard.press("Escape");
    await page.reload();
    await expect(button("Inspect palette")).toBeVisible();
    await info.attach("computed-colors", { body: JSON.stringify(results, null, 2), contentType: "application/json" });
    console.log(theme, Object.entries(results).map(([label,x]) =>
      label + " " + x.fg + "/" + x.bg + " " + x.ratio.toFixed(2)).join(" | "));
  });
}
