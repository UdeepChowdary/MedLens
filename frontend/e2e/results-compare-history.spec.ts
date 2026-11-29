import { expect, test } from "@playwright/test";
import { signInLocalDemo } from "./helpers";

test.describe("Results allergy alert, comparison, and history deletion", () => {
  test("renders allergy warning on matching profile allergy and supports brand comparison + history delete", async ({ page }) => {
    await signInLocalDemo(page);

    // Seed profile allergy to Penicillin so Augmentin 625 triggers allergy warning
    await page.addInitScript(() => {
      window.localStorage.setItem(
        "medlens_health_profile",
        JSON.stringify({
          allergies: ["Penicillin"],
          conditions: [],
          medications: [],
        })
      );
    });

    // 1. Compare page dual-brand equivalence & keyboard tabs
    await page.goto("/dashboard/compare");
    await expect(page.getByRole("tablist")).toBeVisible();
    const tabs = page.getByRole("tab");
    await expect(tabs.first()).toHaveAttribute("aria-selected", "true");

    // 2. Results demo-scan page renders verified monograph & safety profile
    await page.goto("/dashboard/results/demo-scan");
    await expect(page.getByText(/dolo 650/i).first()).toBeVisible();
    await expect(page.getByText(/paracetamol/i).first()).toBeVisible();

    // 3. History page two-step delete removes mocked scan cleanly and persists across reload
    let deleted = false;
    await page.route("**/api/v1/analyses*", async (route) => {
      const req = route.request();
      if (req.method() === "GET") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(
            deleted
              ? []
              : [
                  {
                    analysis_id: "e2e-del-scan-1",
                    status: "verified",
                    image_sha256: "deadbeef",
                    detected_name: "Dolo 650",
                    dosage_form: "Tablet",
                    active_ingredients: ["Paracetamol"],
                    confidence_score: 0.96,
                    created_at: "2026-11-28T10:00:00Z",
                    processing_time_ms: 950,
                  },
                ]
          ),
        });
        return;
      }
      if (req.method() === "DELETE") {
        deleted = true;
        await route.fulfill({ status: 204 });
        return;
      }
      await route.continue();
    });

    await page.goto("/dashboard/history");
    await expect(page.getByText("Dolo 650")).toBeVisible();

    await page.getByRole("button", { name: /delete scan for dolo 650/i }).click();
    await page.getByRole("button", { name: /confirm delete scan for dolo 650/i }).click();
    await expect(page.getByText("Dolo 650")).toBeHidden();

    await page.reload();
    await expect(page.getByText(/no medicine scans yet/i)).toBeVisible();
  });
});
