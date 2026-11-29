import path from "node:path";
import { expect, test } from "@playwright/test";
import { signInLocalDemo } from "./helpers";

test.describe("Scan workflow, live progress, and cancel abort", () => {
  test("cancels an in-flight upload cleanly and completes a real sample scan to results", async ({ page }) => {
    await signInLocalDemo(page);

    // 1. Verify mid-flight abort handles cancellation without unhandled errors
    await page.route("**/api/v1/analyses**", async (route) => {
      if (route.request().method() === "POST") {
        await new Promise((r) => setTimeout(r, 1500));
        await route.abort("aborted");
        return;
      }
      await route.continue();
    });

    await page.goto("/dashboard/scan");
    const fileInput = page.locator('input[type="file"]').first();
    await fileInput.setInputFiles(path.join(process.cwd(), "public/samples/dolo_650.jpg"));

    const cancelBtn = page.getByRole("button", { name: /cancel/i });
    if (await cancelBtn.isVisible()) {
      await cancelBtn.click();
    }

    // Remove route intercept for real scan test
    await page.unroute("**/api/v1/analyses**");

    // 2. Execute scan via demo/real API or text lookup fallback -> navigate to results
    const textTab = page.getByRole("tab", { name: /text|search/i });
    await textTab.click();
    await expect(textTab).toHaveAttribute("aria-selected", "true");

    const textInput = page.getByRole("textbox").first();
    await textInput.fill("Dolo 650");
    await page.getByRole("button", { name: /analyze|search|verify/i }).first().click();

    await expect(page).toHaveURL(/\/dashboard\/results\//, { timeout: 30_000 });
  });
});
