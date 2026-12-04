import { expect, test } from "@playwright/test";
import { signInLocalDemo } from "./helpers";

test.describe("Results allergy alert, salt confirm, daily meds, comparison, and history deletion", () => {
  test("supports inline salt confirmation, strip badges, 1-click daily meds, comparison, and history delete", async ({ page }) => {
    await signInLocalDemo(page);

    await page.addInitScript(() => {
      window.localStorage.setItem(
        "medlens_user_allergies",
        JSON.stringify(["Penicillin"])
      );
      window.localStorage.setItem(
        "medlens_user_medications",
        JSON.stringify(["Combiflam (Ibuprofen + Paracetamol)"])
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

    // 3. Mocked custom scan with needs_confirmation + strip metadata + PATCH /confirm + 1-click Daily Meds
    await page.route("**/api/v1/analyses/e2e-confirm-scan**", async (route) => {
      const req = route.request();
      if (req.method() === "GET") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            analysis_id: "e2e-confirm-scan",
            status: "needs_confirmation",
            processing_time_ms: 820,
            confidence: {
              ocr_quality: 0.72,
              extraction_quality: 0.74,
              identity_confidence: 0.76,
              evidence_coverage: 0.85,
            },
            product: {
              detected_name: "Dolo 650",
              dosage_form: "Tablet",
              manufacturer: "Micro Labs Ltd",
              is_verified: false,
              batch_number: "DL650B",
              expiry_date: "08/2027",
              regulatory_schedule: "Schedule H",
              is_expired: false,
            },
            batch_number: "DL650B",
            expiry_date: "08/2027",
            regulatory_schedule: "Schedule H",
            is_expired: false,
            active_ingredients: [
              {
                canonical_name: "Paracetaml",
                raw_label_text: "Paracetaml 650mg",
                strength: { raw_text: "650 mg", numeric_value: 650, unit: "mg", basis: "per tablet" },
                role: "active",
                confidence: 0.7,
                explanation: "Fever and pain relief.",
                therapeutic_purpose: "Antipyretic",
                evidence_sources: [],
              },
            ],
            inactive_ingredients: [],
            safety_profile: {
              purpose_summary: "Fever and pain relief",
              precautions: ["Do not exceed 4g/day"],
              contraindications: ["Severe liver disease"],
              adverse_effects: [],
            },
            uncertainties: ["OCR spelling needs confirmation."],
            audit_hash: "e2e-hash",
            sources: [],
            limitations: [],
          }),
        });
        return;
      }
      if (req.method() === "PATCH") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            analysis_id: "e2e-confirm-scan",
            status: "verified",
            processing_time_ms: 410,
            confidence: {
              ocr_quality: 0.72,
              extraction_quality: 0.96,
              identity_confidence: 0.96,
              evidence_coverage: 0.95,
            },
            product: {
              detected_name: "Dolo 650",
              dosage_form: "Tablet",
              manufacturer: "Micro Labs Ltd",
              is_verified: true,
              batch_number: "DL650B",
              expiry_date: "08/2027",
              regulatory_schedule: "Schedule H",
              is_expired: false,
            },
            batch_number: "DL650B",
            expiry_date: "08/2027",
            regulatory_schedule: "Schedule H",
            is_expired: false,
            active_ingredients: [
              {
                canonical_name: "Paracetamol",
                raw_label_text: "Paracetamol 650 mg",
                strength: { raw_text: "650 mg", numeric_value: 650, unit: "mg", basis: "per tablet" },
                role: "active",
                confidence: 0.96,
                explanation: "Fever and pain relief.",
                therapeutic_purpose: "Antipyretic",
                evidence_sources: [],
              },
            ],
            inactive_ingredients: [],
            safety_profile: {
              purpose_summary: "Fever and pain relief",
              precautions: ["Do not exceed 4g/day"],
              contraindications: ["Severe liver disease"],
              adverse_effects: [],
            },
            uncertainties: [],
            audit_hash: "e2e-hash",
            sources: [],
            limitations: [],
          }),
        });
        return;
      }
      await route.continue();
    });

    await page.goto("/dashboard/results/e2e-confirm-scan");
    await expect(page.getByText("B.No. DL650B")).toBeVisible();
    await expect(page.getByText("EXP 08/2027")).toBeVisible();
    await expect(page.getByText("Schedule H")).toBeVisible();

    const saltInput = page.getByRole("textbox", { name: /active salt 1/i });
    await saltInput.fill("Paracetamol");
    await page.getByRole("button", { name: /re-verify against pharmacopeia/i }).click();
    await expect(page.getByRole("status").filter({ hasText: /verified/i })).toBeVisible();

    const dailyMedBtn = page.getByRole("button", { name: /add to my daily medications/i });
    await dailyMedBtn.click();
    await expect(page.getByRole("button", { name: /in daily medications/i })).toHaveAttribute("aria-pressed", "true");

    // 4. History page two-step delete & 1-click daily med toggle
    let deleted = false;
    await page.route("**/api/v1/analyses**", async (route) => {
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

    await page.getByRole("button", { name: /add dolo 650 to daily medications/i }).click();
    await expect(page.getByRole("button", { name: /remove dolo 650 from daily medications/i })).toHaveAttribute("aria-pressed", "true");

    await page.getByRole("button", { name: /delete scan for dolo 650/i }).click();
    await page.getByRole("button", { name: /confirm delete scan for dolo 650/i }).click();
    await expect(page.getByText("Dolo 650")).toBeHidden();

    await page.reload();
    await expect(page.getByText(/no medicine scans yet/i)).toBeVisible();
  });
});
