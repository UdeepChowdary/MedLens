import React from "react";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import StructuredText from "@/components/report/StructuredText";
import { simplifyClinicalItems, simplifyPurposeSummary } from "@/lib/clinicalSimplifier";
import { buildStructuredReportPdf } from "@/lib/reportExport";
import type { AnalysisResponse } from "@/lib/api";

describe("StructuredText, Clinical Simplifier & PDF Report Export", () => {
  it("renders markdown headings, bold text, and bullet lists as structured DOM", () => {
    const raw = [
      "### Dosage Guidance",
      "Take **Paracetamol 650 mg** after food.",
      "- Maximum 4 doses in 24 hours",
      "- Avoid alcohol while taking this medicine",
    ].join("\n");

    const { container } = render(<StructuredText text={raw} />);
    expect(screen.getByRole("heading", { name: "Dosage Guidance" })).toBeTruthy();
    expect(container.querySelector("strong")?.textContent).toBe("Paracetamol 650 mg");
    const items = container.querySelectorAll("ul > li");
    expect(items.length).toBe(2);
    expect(items[0].textContent).toContain("Maximum 4 doses in 24 hours");
  });

  it("strips IUPAC formulas, FDA section numbers, and reporting boilerplate into clean bullets", () => {
    const noisyPurpose = [
      "1 INDICATIONS AND USAGE Atorvastatin calcium tablets are indicated to reduce the risk of myocardial infarction.",
      "Available under Pradhan Mantri Bhartiya Janaushadhi Pariyojana (PMBJP) generic program: Atorvastatin Tablets IP 10mg (~Rs. 18.00).",
      "Standard chemical identifier: (3R,5R)-7-[2-(4-fluorophenyl)-3-phenyl-4-(phenylcarbamoyl)-5-propan-2-ylpyrrol-1-yl]-3,5-dihydroxyheptanoic acid.",
      "Regulated pharmaceutical substance listed under Drugs & Cosmetics Rules (India).",
    ].join(" | ");

    const { points, genericNote } = simplifyPurposeSummary(noisyPurpose);
    expect(points.length).toBe(1);
    expect(points[0]).not.toMatch(/1 INDICATIONS AND USAGE/i);
    expect(points[0]).not.toMatch(/Standard chemical identifier/i);
    expect(genericNote).toContain("PMBJP");

    const cleanedWarnings = simplifyClinicalItems([
      "4 CONTRAINDICATIONS Active liver failure [see Warnings and Precautions (5.3)].",
      "Active liver failure",
      "To report SUSPECTED ADVERSE REACTIONS, contact FDA at 1-800-FDA-1088.",
    ]);
    expect(cleanedWarnings.length).toBe(1);
    expect(cleanedWarnings[0]).toBe("Active liver failure.");
  });

  it("builds a valid PDF report using jsPDF", () => {
    const sampleReport: AnalysisResponse = {
      analysis_id: "test-report-1",
      status: "verified",
      product: {
        detected_name: "Dolo 650",
        manufacturer: "Micro Labs Ltd",
        dosage_form: "Tablet",
        is_verified: true,
      },
      active_ingredients: [
        {
          canonical_name: "Paracetamol",
          raw_label_text: "Paracetamol IP 650 mg",
          strength: { numeric_value: 650, unit: "mg", raw_text: "650 mg" },
          role: "active",
          confidence: 0.99,
          explanation: "Analgesic and antipyretic agent.",
          therapeutic_purpose: "Fever and mild-to-moderate pain relief",
          evidence_sources: [],
        },
      ],
      inactive_ingredients: [],
      safety_profile: {
        purpose_summary: "Antipyretic and analgesic used for fever and pain relief.",
        precautions: ["Do not exceed 4,000 mg/day"],
        contraindications: ["Severe hepatic impairment"],
        adverse_effects: ["Nausea"],
      },
      confidence: {
        ocr_quality: 0.96,
        extraction_quality: 0.98,
        identity_confidence: 0.99,
        evidence_coverage: 0.95,
      },
      uncertainties: [],
      limitations: ["Informational summary only."],
      processing_time_ms: 1200,
      sources: [],
      audit_hash: "sha256-test-digest",
    };

    const doc = buildStructuredReportPdf(sampleReport);
    const pdfBytes = doc.output("arraybuffer");
    expect(pdfBytes.byteLength).toBeGreaterThan(500);
  });
});
