"use client";

import React, { useState } from "react";
import {
  AnalysisConfirmItem,
  AnalysisResponse,
  confirmAnalysisIngredients,
  IngredientReport,
  VerificationState,
} from "@/lib/api";

interface SaltConfirmationBarProps {
  analysisId: string;
  initialStatus: VerificationState;
  productName: string;
  activeIngredients: IngredientReport[];
  onConfirmed: (updated: AnalysisResponse) => void;
}

interface EditableSaltRow {
  id: string;
  canonical_name: string;
  strength_numeric: string;
  strength_unit: string;
  basis: string;
}

function toEditableRows(ingredients: IngredientReport[]): EditableSaltRow[] {
  if (ingredients.length === 0) {
    return [{ id: "salt-0", canonical_name: "", strength_numeric: "", strength_unit: "mg", basis: "per tablet" }];
  }
  return ingredients.map((ing, idx) => ({
    id: `salt-${idx}-${ing.canonical_name}`,
    canonical_name: ing.canonical_name || "",
    strength_numeric:
      typeof ing.strength?.numeric_value === "number" && ing.strength.numeric_value > 0
        ? String(ing.strength.numeric_value)
        : "",
    strength_unit: ing.strength?.unit || "mg",
    basis: ing.strength?.basis || "per tablet",
  }));
}

export default function SaltConfirmationBar({
  analysisId,
  initialStatus,
  productName,
  activeIngredients,
  onConfirmed,
}: SaltConfirmationBarProps) {
  const needsReviewByDefault = initialStatus !== "verified";
  const [isExpanded, setIsExpanded] = useState(needsReviewByDefault);
  const [editedProductName, setEditedProductName] = useState(productName);
  const [rows, setRows] = useState<EditableSaltRow[]>(() => toEditableRows(activeIngredients));
  const [isReverifying, setIsReverifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleAddRow = () => {
    if (rows.length >= 10) return;
    setRows((prev) => [
      ...prev,
      {
        id: `salt-${Date.now()}-${prev.length}`,
        canonical_name: "",
        strength_numeric: "",
        strength_unit: "mg",
        basis: "per tablet",
      },
    ]);
  };

  const handleRemoveRow = (id: string) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((r) => r.id !== id));
  };

  const handleRowChange = (id: string, field: keyof EditableSaltRow, value: string) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, [field]: value } : r)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);

    const payloadIngredients: AnalysisConfirmItem[] = [];
    for (const row of rows) {
      const name = row.canonical_name.trim();
      if (!name) continue;

      let numericVal: number | null = null;
      if (row.strength_numeric.trim()) {
        const parsed = Number(row.strength_numeric.trim());
        if (!Number.isFinite(parsed) || parsed <= 0) {
          setErrorMsg(`Strength for "${name}" must be a positive number.`);
          return;
        }
        numericVal = parsed;
      }

      payloadIngredients.push({
        canonical_name: name,
        strength_numeric: numericVal,
        strength_unit: row.strength_unit.trim() || "mg",
        basis: row.basis.trim() || "per tablet",
      });
    }

    if (payloadIngredients.length === 0) {
      setErrorMsg("Enter at least one active pharmaceutical salt to re-verify.");
      return;
    }

    setIsReverifying(true);
    try {
      const { data, error } = await confirmAnalysisIngredients(analysisId, {
        ingredients: payloadIngredients,
        product_name: editedProductName.trim() || null,
      });

      if (error) {
        setErrorMsg(error.message || "Unable to re-verify edited salts.");
        return;
      }

      if (data) {
        onConfirmed(data);
        setRows(toEditableRows(data.active_ingredients));
        setEditedProductName(data.product.detected_name);
        setStatusMsg(
          `Re-verified against pharmacopeia (${data.status.replace(/_/g, " ")} — ${(data.confidence.identity_confidence * 100).toFixed(0)}% confidence).`
        );
      }
    } finally {
      setIsReverifying(false);
    }
  };

  if (!isExpanded) {
    return (
      <div className="print-hide" style={{ marginBottom: "20px", display: "flex", justifyContent: "flex-end" }}>
        <button
          type="button"
          onClick={() => setIsExpanded(true)}
          style={{
            minHeight: "44px",
            padding: "8px 16px",
            borderRadius: "10px",
            border: "1px solid var(--border)",
            backgroundColor: "var(--card-bg)",
            color: "var(--blue)",
            fontSize: "13px",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          Edit / Confirm Extracted Salts
        </button>
      </div>
    );
  }

  return (
    <section
      aria-label="Confirm or edit extracted salts"
      className="print-hide"
      style={{
        backgroundColor: needsReviewByDefault ? "var(--surface-amber)" : "var(--card-bg)",
        border: needsReviewByDefault ? "1.5px solid var(--border-amber)" : "1px solid var(--border)",
        borderRadius: "16px",
        padding: "20px 22px",
        marginBottom: "24px",
        boxShadow: "var(--shadow-sm)",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px", flexWrap: "wrap", marginBottom: "14px" }}>
        <div>
          <h2 style={{ fontSize: "16.5px", fontWeight: 700, color: needsReviewByDefault ? "var(--amber)" : "var(--text-primary)", margin: "0 0 4px 0" }}>
            {needsReviewByDefault
              ? "Confirm or Correct Extracted Salts"
              : "Edit Extracted Composition"}
          </h2>
          <p style={{ fontSize: "13px", color: "var(--text-secondary)", margin: 0, lineHeight: 1.5 }}>
            If foil glare or creases blurred a salt name or strength, edit the chips below and re-verify against the pharmacopeia database without re-uploading.
          </p>
        </div>

        {!needsReviewByDefault && (
          <button
            type="button"
            onClick={() => setIsExpanded(false)}
            style={{
              minHeight: "44px",
              padding: "8px 12px",
              borderRadius: "8px",
              border: "1px solid var(--border)",
              backgroundColor: "var(--card-bg)",
              color: "var(--text-secondary)",
              fontSize: "12.5px",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Collapse
          </button>
        )}
      </div>

      {errorMsg && (
        <div
          role="alert"
          style={{
            marginBottom: "14px",
            padding: "10px 14px",
            borderRadius: "8px",
            backgroundColor: "var(--red-dim)",
            border: "1px solid var(--border-red)",
            color: "var(--red)",
            fontSize: "13px",
            fontWeight: 600,
          }}
        >
          {errorMsg}
        </div>
      )}

      {statusMsg && (
        <div
          role="status"
          style={{
            marginBottom: "14px",
            padding: "10px 14px",
            borderRadius: "8px",
            backgroundColor: "var(--surface-green)",
            border: "1px solid var(--border-green)",
            color: "var(--green)",
            fontSize: "13px",
            fontWeight: 600,
          }}
        >
          {statusMsg}
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        <div>
          <label
            htmlFor="confirm-product-name"
            style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "var(--text-secondary)", marginBottom: "4px" }}
          >
            Medicine / Brand Name (Optional)
          </label>
          <input
            id="confirm-product-name"
            type="text"
            value={editedProductName}
            onChange={(e) => setEditedProductName(e.target.value)}
            placeholder="e.g. Dolo 650"
            style={{
              width: "100%",
              maxWidth: "360px",
              padding: "9px 12px",
              minHeight: "44px",
              borderRadius: "8px",
              border: "1px solid var(--border)",
              backgroundColor: "var(--input-bg)",
              color: "var(--text-primary)",
              fontSize: "14px",
            }}
          />
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          {rows.map((row, idx) => (
            <div
              key={row.id}
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: "8px",
                padding: "10px 12px",
                borderRadius: "10px",
                backgroundColor: "var(--card-bg)",
                border: "1px solid var(--border)",
              }}
            >
              <div style={{ flex: "2 1 190px" }}>
                <label htmlFor={`salt-name-${row.id}`} className="sr-only">
                  Active salt {idx + 1}
                </label>
                <input
                  id={`salt-name-${row.id}`}
                  type="text"
                  value={row.canonical_name}
                  onChange={(e) => handleRowChange(row.id, "canonical_name", e.target.value)}
                  placeholder="Active salt (e.g. Paracetamol)"
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    minHeight: "44px",
                    borderRadius: "8px",
                    border: "1px solid var(--border)",
                    backgroundColor: "var(--input-bg)",
                    color: "var(--text-primary)",
                    fontSize: "13.5px",
                  }}
                />
              </div>

              <div style={{ flex: "1 1 90px", maxWidth: "120px" }}>
                <label htmlFor={`salt-strength-${row.id}`} className="sr-only">
                  Strength value {idx + 1}
                </label>
                <input
                  id={`salt-strength-${row.id}`}
                  type="number"
                  step="any"
                  min="0.001"
                  value={row.strength_numeric}
                  onChange={(e) => handleRowChange(row.id, "strength_numeric", e.target.value)}
                  placeholder="650"
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    minHeight: "44px",
                    borderRadius: "8px",
                    border: "1px solid var(--border)",
                    backgroundColor: "var(--input-bg)",
                    color: "var(--text-primary)",
                    fontSize: "13.5px",
                  }}
                />
              </div>

              <div style={{ flex: "0 1 88px" }}>
                <label htmlFor={`salt-unit-${row.id}`} className="sr-only">
                  Strength unit {idx + 1}
                </label>
                <select
                  id={`salt-unit-${row.id}`}
                  value={row.strength_unit}
                  onChange={(e) => handleRowChange(row.id, "strength_unit", e.target.value)}
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    minHeight: "44px",
                    borderRadius: "8px",
                    border: "1px solid var(--border)",
                    backgroundColor: "var(--input-bg)",
                    color: "var(--text-primary)",
                    fontSize: "13.5px",
                  }}
                >
                  <option value="mg">mg</option>
                  <option value="mcg">mcg</option>
                  <option value="g">g</option>
                  <option value="ml">ml</option>
                  <option value="IU">IU</option>
                  <option value="%">%</option>
                </select>
              </div>

              <button
                type="button"
                disabled={rows.length <= 1 || isReverifying}
                onClick={() => handleRemoveRow(row.id)}
                aria-label={`Remove ${row.canonical_name || `salt ${idx + 1}`}`}
                style={{
                  minWidth: "44px",
                  minHeight: "44px",
                  borderRadius: "8px",
                  border: "1px solid var(--border)",
                  backgroundColor: "var(--surface)",
                  color: "var(--red)",
                  cursor: rows.length <= 1 || isReverifying ? "not-allowed" : "pointer",
                  opacity: rows.length <= 1 ? 0.45 : 1,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "15px",
                  fontWeight: 700,
                }}
              >
                ✕
              </button>
            </div>
          ))}
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginTop: "4px" }}>
          <button
            type="button"
            disabled={rows.length >= 10 || isReverifying}
            onClick={handleAddRow}
            style={{
              minHeight: "44px",
              padding: "8px 14px",
              borderRadius: "8px",
              border: "1px dashed var(--border)",
              backgroundColor: "var(--card-bg)",
              color: "var(--blue)",
              fontSize: "13px",
              fontWeight: 600,
              cursor: rows.length >= 10 || isReverifying ? "not-allowed" : "pointer",
            }}
          >
            + Add Salt
          </button>

          <button
            type="submit"
            disabled={isReverifying}
            className="btn-primary"
            style={{
              minHeight: "44px",
              padding: "10px 20px",
              fontSize: "14px",
              opacity: isReverifying ? 0.65 : 1,
            }}
          >
            {isReverifying ? "Re-Verifying..." : "Re-Verify Against Pharmacopeia"}
          </button>
        </div>
      </form>
    </section>
  );
}
