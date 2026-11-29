"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { checkInteractions, InteractionRecord } from "@/lib/api";
import {
  COMMON_MEDICATIONS,
  resolveMedicationSalts,
  toIngredientId,
  formatSaltName,
  findDuplicateActiveSalts,
  DuplicateTherapyWarning,
} from "@/lib/medications";

export default function InteractionCheckerPanel() {
  const [selectedMeds, setSelectedMeds] = useState<string[]>([]);
  const [customInput, setCustomInput] = useState("");
  const [isChecking, setIsChecking] = useState(false);
  const [hasChecked, setHasChecked] = useState(false);
  const [apiInteractions, setApiInteractions] = useState<InteractionRecord[]>([]);
  const [duplicateWarnings, setDuplicateWarnings] = useState<DuplicateTherapyWarning[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Load saved daily medications from Profile on mount
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const stored = localStorage.getItem("medlens_user_medications");
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setSelectedMeds(parsed);
          }
        }
      } catch {
        // Storage fallback
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const addMedication = (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (!selectedMeds.some((m) => m.toLowerCase() === trimmed.toLowerCase())) {
      setSelectedMeds((prev) => [...prev, trimmed]);
      setHasChecked(false);
      setErrorMsg(null);
    }
    setCustomInput("");
  };

  const removeMedication = (name: string) => {
    setSelectedMeds((prev) => prev.filter((m) => m !== name));
    setHasChecked(false);
  };

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, []);

  const runInteractionCheck = useCallback(async () => {
    if (selectedMeds.length < 2) return;
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsChecking(true);
    setErrorMsg(null);
    setApiInteractions([]);

    const medEntries = selectedMeds.map((name) => ({
      name,
      salts: resolveMedicationSalts(name),
    }));

    // 1. Local duplicate active-ingredient check
    const duplicates = findDuplicateActiveSalts(medEntries);
    setDuplicateWarnings(duplicates);

    // 2. Collect unique canonical `ing-*` IDs for backend interaction check
    const uniqueIds = Array.from(
      new Set(medEntries.flatMap((m) => m.salts.map((s) => toIngredientId(s))))
    );

    if (uniqueIds.length >= 2) {
      const { data, error } = await checkInteractions(uniqueIds, controller.signal);
      if (controller.signal.aborted) return;
      if (error) {
        if (error.error_code !== "ERR_ABORTED") setErrorMsg(error.message);
      } else if (data) {
        setApiInteractions(data);
      }
    }

    if (!controller.signal.aborted) {
      setHasChecked(true);
      setIsChecking(false);
    }
  }, [selectedMeds]);

  const severityStyle = (sev: string) => {
    const s = sev.toLowerCase();
    if (s === "major" || s === "high") {
      return { bg: "var(--red-dim)", border: "var(--border-red)", color: "var(--red)", label: "MAJOR" };
    }
    if (s === "moderate") {
      return { bg: "var(--surface-amber)", border: "var(--border-amber)", color: "var(--amber)", label: "MODERATE" };
    }
    return { bg: "var(--surface-blue)", border: "var(--blue-border)", color: "var(--blue)", label: sev.toUpperCase() || "MINOR" };
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
      {/* Builder Card */}
      <div
        style={{
          backgroundColor: "var(--card-bg)",
          border: "1px solid var(--border)",
          borderRadius: "16px",
          padding: "24px",
          boxShadow: "var(--shadow-sm)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "12px", marginBottom: "16px" }}>
          <div>
            <h2 style={{ fontSize: "18px", fontWeight: 700, color: "var(--text-primary)", margin: "0 0 4px 0" }}>
              Multi-Drug Interaction &amp; Duplicate Salt Checker
            </h2>
            <p style={{ fontSize: "13.5px", color: "var(--text-secondary)", margin: 0 }}>
              Add 2 or more medicines you take together to check pairwise drug interactions and duplicate active ingredients.
            </p>
          </div>
          <Link href="/dashboard/profile" style={{ fontSize: "13px", fontWeight: 600, color: "var(--blue)", textDecoration: "none" }}>
            Edit saved daily meds →
          </Link>
        </div>

        {/* Add Medication Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addMedication(customInput);
          }}
          style={{ display: "flex", gap: "10px", flexWrap: "wrap", marginBottom: "16px" }}
        >
          <label htmlFor="interaction-med-input" className="sr-only">
            Add medicine name or active ingredient
          </label>
          <input
            id="interaction-med-input"
            type="text"
            value={customInput}
            onChange={(e) => setCustomInput(e.target.value)}
            placeholder="Type medicine or salt (e.g. Clopilet 75, Omeprazole, Atorvastatin, Fluconazole)..."
            style={{
              flex: "1 1 260px",
              padding: "11px 14px",
              borderRadius: "10px",
              border: "1px solid var(--border)",
              backgroundColor: "var(--input-bg)",
              color: "var(--text-primary)",
              fontSize: "14px",
            }}
          />
          <button
            type="submit"
            disabled={!customInput.trim()}
            className="btn-secondary"
            style={{ padding: "11px 18px", fontSize: "14px", opacity: !customInput.trim() ? 0.55 : 1 }}
          >
            + Add Medicine
          </button>
        </form>

        {/* Quick-Add Common Medications */}
        <div style={{ marginBottom: "18px" }}>
          <div style={{ fontSize: "12px", fontWeight: 600, color: "var(--text-secondary)", marginBottom: "8px" }}>
            Quick add common medicines:
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
            {COMMON_MEDICATIONS.filter(
              (opt) => !selectedMeds.some((m) => m.toLowerCase() === opt.label.toLowerCase())
            )
              .slice(0, 10)
              .map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => addMedication(opt.label)}
                  style={{
                    fontSize: "12px",
                    padding: "5px 10px",
                    borderRadius: "16px",
                    border: "1px solid var(--border)",
                    backgroundColor: "var(--surface)",
                    color: "var(--text-primary)",
                    cursor: "pointer",
                  }}
                >
                  + {opt.label}
                </button>
              ))}
          </div>
        </div>

        {/* Selected List */}
        <div
          style={{
            backgroundColor: "var(--surface)",
            border: "1px solid var(--border)",
            borderRadius: "12px",
            padding: "16px",
            marginBottom: "18px",
          }}
        >
          <div style={{ fontSize: "12.5px", fontWeight: 700, color: "var(--text-secondary)", marginBottom: "10px", textTransform: "uppercase", letterSpacing: "0.04em" }}>
            Medicines to Check ({selectedMeds.length})
          </div>

          {selectedMeds.length === 0 ? (
            <p style={{ margin: 0, fontSize: "13.5px", color: "var(--text-secondary)" }}>
              No medicines added yet. Pick at least 2 above to run an interaction check.
            </p>
          ) : (
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
              {selectedMeds.map((med) => {
                const salts = resolveMedicationSalts(med).map(formatSaltName).join(" + ");
                return (
                  <div
                    key={med}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "4px",
                      padding: "0 2px 0 12px",
                      borderRadius: "8px",
                      backgroundColor: "var(--card-bg)",
                      border: "1px solid var(--border)",
                      fontSize: "13.5px",
                      color: "var(--text-primary)",
                    }}
                  >
                    <div>
                      <span style={{ fontWeight: 600 }}>{med}</span>
                      {salts && (
                        <span style={{ fontSize: "11.5px", color: "var(--text-muted)", marginLeft: "6px" }}>
                          ({salts})
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => removeMedication(med)}
                      aria-label={`Remove ${med}`}
                      style={{
                        background: "none",
                        border: "none",
                        color: "var(--text-muted)",
                        cursor: "pointer",
                        fontSize: "14px",
                        minWidth: "44px",
                        minHeight: "44px",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      ✕
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "12px" }}>
          <button
            type="button"
            onClick={() => void runInteractionCheck()}
            disabled={selectedMeds.length < 2 || isChecking}
            className="btn-primary"
            style={{
              padding: "11px 24px",
              fontSize: "14.5px",
              opacity: selectedMeds.length < 2 || isChecking ? 0.55 : 1,
              cursor: selectedMeds.length < 2 || isChecking ? "not-allowed" : "pointer",
            }}
          >
            {isChecking ? "Checking Interactions..." : "Check Drug Interactions"}
          </button>
          {selectedMeds.length < 2 && (
            <span style={{ fontSize: "12.5px", color: "var(--text-muted)" }}>
              Add at least 2 medicines to check pairwise interactions.
            </span>
          )}
        </div>
      </div>

      {/* Error */}
      {errorMsg && (
        <div
          role="alert"
          style={{
            backgroundColor: "var(--red-dim)",
            border: "1px solid var(--border-red)",
            borderRadius: "12px",
            padding: "16px 20px",
            color: "var(--red)",
            fontSize: "14px",
          }}
        >
          <strong>Interaction Lookup Error:</strong> {errorMsg}
        </div>
      )}

      {/* Results */}
      {hasChecked && !isChecking && (
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          {/* Duplicate Therapy Warnings */}
          {duplicateWarnings.map((dup) => (
            <div
              key={dup.salt}
              role="alert"
              style={{
                backgroundColor: "var(--red-dim)",
                border: "1.5px solid var(--red)",
                borderRadius: "14px",
                padding: "18px 22px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "6px" }}>
                <span style={{ fontSize: "11px", fontWeight: 700, padding: "2px 8px", borderRadius: "6px", backgroundColor: "var(--red)", color: "#ffffff" }}>
                  DUPLICATE ACTIVE SALT
                </span>
                <h3 style={{ fontSize: "16px", fontWeight: 700, color: "var(--red)", margin: 0 }}>
                  Multiple medicines contain {dup.salt}
                </h3>
              </div>
              <p style={{ fontSize: "13.5px", color: "var(--text-primary)", margin: 0, lineHeight: 1.5 }}>
                Both <strong>{dup.medications.join("</strong> and <strong>")}</strong> deliver <strong>{dup.salt}</strong>. Taking them together increases overdose or organ toxicity risk unless specifically directed by your doctor.
              </p>
            </div>
          ))}

          {/* Documented Pairwise Interactions */}
          {apiInteractions.map((item, idx) => {
            const st = severityStyle(item.severity);
            return (
              <div
                key={idx}
                style={{
                  backgroundColor: "var(--card-bg)",
                  border: `1.5px solid ${st.border}`,
                  borderRadius: "14px",
                  padding: "20px 22px",
                  boxShadow: "var(--shadow-sm)",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "8px" }}>
                  <h3 style={{ fontSize: "16.5px", fontWeight: 700, color: "var(--text-primary)", margin: 0 }}>
                    {formatSaltName(item.ingredient_a)} + {formatSaltName(item.ingredient_b)}
                  </h3>
                  <span
                    style={{
                      fontSize: "11.5px",
                      fontWeight: 700,
                      padding: "3px 10px",
                      borderRadius: "6px",
                      backgroundColor: st.bg,
                      color: st.color,
                      border: `1px solid ${st.border}`,
                    }}
                  >
                    {st.label} INTERACTION
                  </span>
                </div>
                <p style={{ fontSize: "14px", color: "var(--text-secondary)", lineHeight: 1.55, margin: "0 0 8px 0" }}>
                  {item.clinical_effect}
                </p>
                <div style={{ fontSize: "11.5px", color: "var(--text-muted)" }}>
                  Source: <span style={{ fontFamily: "var(--font-mono)" }}>{item.source_id}</span> • {item.coverage_note}
                </div>
              </div>
            );
          })}

          {/* Clean Empty Coverage Notice */}
          {duplicateWarnings.length === 0 && apiInteractions.length === 0 && !errorMsg && (
            <div
              style={{
                backgroundColor: "var(--surface-green)",
                border: "1px solid var(--border-green)",
                borderRadius: "14px",
                padding: "20px 24px",
              }}
            >
              <h3 style={{ fontSize: "16px", fontWeight: 700, color: "var(--green)", margin: "0 0 6px 0" }}>
                No Documented Interactions Found in Consulted Sources
              </h3>
              <p style={{ fontSize: "13.5px", color: "var(--text-secondary)", margin: 0, lineHeight: 1.55 }}>
                No pairwise interaction or duplicate active salt was found in the MedLens curated monograph database for these selections. Note: absence of a record in consulted sources does not guarantee absence of clinical interaction—always confirm new combinations with a pharmacist.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
