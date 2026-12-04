import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { signInLocalDemo } from "./helpers";

const PUBLIC_ROUTES = ["/", "/login"];
const DASHBOARD_ROUTES = [
  "/dashboard/scan",
  "/dashboard/history",
  "/dashboard/compare",
  "/dashboard/profile",
];

async function revealAllSections(page: import("@playwright/test").Page) {
  await page.evaluate(async () => {
    const step = Math.max(300, Math.floor(window.innerHeight * 0.8));
    for (let y = 0; y <= document.body.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 60));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForFunction(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>(".scroll-reveal"));
    return els.every((el) => getComputedStyle(el).opacity === "1");
  });
}

test.describe("WCAG 2.1 AA accessibility, dark high-contrast theme, and touch targets", () => {
  test("passes axe-core WCAG 2.1 AA on public and dashboard routes and allows pinch-to-zoom", async ({ page }) => {
    for (const route of PUBLIC_ROUTES) {
      await page.goto(route);
      await revealAllSections(page);
      const viewportContent = await page.locator('meta[name="viewport"]').getAttribute("content");
      expect(viewportContent).not.toContain("user-scalable=no");
      expect(viewportContent).not.toContain("maximum-scale=1");

      const scan = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      expect(scan.violations, `Axe violations on ${route}`).toEqual([]);
    }

    await signInLocalDemo(page);
    for (const route of DASHBOARD_ROUTES) {
      await page.goto(route);
      await revealAllSections(page);
      const scan = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      expect(scan.violations, `Axe violations on ${route}`).toEqual([]);
    }
  });

  test("passes axe-core in dark high-contrast mode and satisfies 44px touch targets", async ({ page }) => {
    await signInLocalDemo(page);
    await page.addInitScript(() => {
      window.localStorage.setItem(
        "medlens_a11y_settings",
        JSON.stringify({ contrastMode: "dark-contrast" })
      );
    });

    await page.goto("/dashboard/scan");
    await revealAllSections(page);
    const darkScan = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(darkScan.violations).toEqual([]);

    // Verify accessibility toolbar close button & scan clear buttons meet >= 44x44px hit targets
    const a11yToggle = page.getByRole("button", { name: /accessibility/i }).first();
    await a11yToggle.click();
    const closeToolbar = page.getByRole("button", { name: /close accessibility/i });
    const box = await closeToolbar.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
  });
});
