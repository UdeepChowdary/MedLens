// @vitest-environment jsdom
import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import ProductOverview from "@/components/report/ProductOverview";
import SaltConfirmationBar from "@/components/report/SaltConfirmationBar";
import { filterOtherDailyMedications } from "@/lib/medications";
import type { AnalysisResponse } from "@/lib/api";

const confirmMock = vi.fn();

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    confirmAnalysisIngredients: (...args: unknown[]) => confirmMock(...args),
  };
});

describe("Strip metadata badges, SaltConfirmationBar, and daily-med self-deduplication", () => {
  beforeEach(() => {
    confirmMock.mockReset();
  });

  it("renders Schedule H1, Batch, and Expired badges with OCR verification notice only when provided", () => {
    render(
      <ProductOverview
        name="Augmentin 625 Duo"
        manufacturer="GSK"
        dosageForm="Tablet"
        confidence={0.94}
        batchNumber="AB1234"
        expiryDate="01/2024"
        regulatorySchedule="Schedule H1"
        isExpired={true}
      />
    );

    expect(screen.getByText("Schedule H1")).toBeInTheDocument();
    expect(screen.getByText("B.No. AB1234")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("EXP 01/2024 • EXPIRED");
    expect(screen.getByText(/ocr detected — verify on physical strip/i)).toBeInTheDocument();
  });

  it("submits edited salt chips via PATCH confirm and passes server response to onConfirmed", async () => {
    const updatedReport = {
      analysis_id: "scan-edit-1",
      status: "verified",
      processing_time_ms: 420,
      confidence: {
        ocr_quality: 0.72,
        extraction_quality: 0.95,
        identity_confidence: 0.96,
        evidence_coverage: 0.95,
      },
      product: {
        detected_name: "Dolo 650",
        dosage_form: "Tablet",
        manufacturer: "Micro Labs",
        is_verified: true,
      },
      active_ingredients: [
        {
          canonical_name: "Paracetamol",
          raw_label_text: "Paracetamol 650 mg",
          strength: { raw_text: "650 mg", numeric_value: 650, unit: "mg", basis: "per tablet" },
          role: "active",
          confidence: 0.96,
          explanation: "Analgesic and antipyretic.",
          therapeutic_purpose: "Fever and pain relief",
          evidence_sources: [],
        },
      ],
      inactive_ingredients: [],
      safety_profile: {
        purpose_summary: "Pain and fever",
        precautions: [],
        contraindications: [],
        adverse_effects: [],
      },
      uncertainties: [],
      audit_hash: "hash123",
      sources: [],
      limitations: [],
    } satisfies AnalysisResponse;

    confirmMock.mockResolvedValue({ data: updatedReport, error: null });
    const onConfirmed = vi.fn();

    render(
      <SaltConfirmationBar
        analysisId="scan-edit-1"
        initialStatus="needs_confirmation"
        productName="Dolo 650"
        activeIngredients={[
          {
            canonical_name: "Paracetaml",
            raw_label_text: "Paracetaml 650 mg",
            strength: { raw_text: "650 mg", numeric_value: 650, unit: "mg", basis: "per tablet" },
            role: "active",
            confidence: 0.65,
            explanation: "",
            therapeutic_purpose: "",
            evidence_sources: [],
          },
        ]}
        onConfirmed={onConfirmed}
      />
    );

    const saltInput = screen.getByDisplayValue("Paracetaml");
    fireEvent.change(saltInput, { target: { value: "Paracetamol" } });
    fireEvent.click(screen.getByRole("button", { name: /re-verify against pharmacopeia/i }));

    await waitFor(() => expect(confirmMock).toHaveBeenCalledTimes(1));
    expect(confirmMock).toHaveBeenCalledWith("scan-edit-1", {
      ingredients: [
        {
          canonical_name: "Paracetamol",
          strength_numeric: 650,
          strength_unit: "mg",
          basis: "per tablet",
        },
      ],
      product_name: "Dolo 650",
    });
    expect(onConfirmed).toHaveBeenCalledWith(updatedReport);
    expect(await screen.findByRole("status")).toHaveTextContent(/verified/i);
  });

  it("filters out the current medicine from daily meds to prevent false self-duplicate warnings", () => {
    const filtered = filterOtherDailyMedications(
      ["Dolo 650 (Paracetamol)", "Combiflam (Ibuprofen + Paracetamol)"],
      "Dolo 650"
    );
    expect(filtered).toEqual(["Combiflam (Ibuprofen + Paracetamol)"]);
  });
});
