import React from "react";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import StructuredText from "@/components/report/StructuredText";
import { buildStructuredReportHtml } from "@/lib/reportExport";
import type { AnalysisResponse } from "@/lib/api";

describe("StructuredText & Report Export", () => {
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

  it("builds a clean self-contained HTML report and escapes untrusted characters", () => {
    const sampleReport: AnalysisResponse = {
      analysis_id: "test-report-1",
      status: "verified",
      product: {
        detected_name: "Dolo 650 <script>",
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
        purpose_summary: "Antipyretic and analgesic",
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

    const html = buildStructuredReportHtml(sampleReport);
    expect(html).toContain("Active Pharmaceutical Ingredients (1)");
    expect(html).toContain("Paracetamol");
    expect(html).toContain("Dolo 650 &lt;script&gt;");
    expect(html).not.toContain("<script>");
    expect(html).toContain("Verification Digest: sha256-test-digest");
  });
});
