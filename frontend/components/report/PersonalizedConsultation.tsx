"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  personalizeAnalysis,
  PersonalizeResponse,
  getStoredGeminiApiKey,
  setStoredGeminiApiKey,
} from "@/lib/api";

interface PersonalizedConsultationProps {
  analysisId: string;
  productName: string;
  activeIngredients: string[];
  dosages: string[];
  manufacturer?: string;
}

export default function PersonalizedConsultation({
  analysisId,
  productName,
  activeIngredients,
  dosages,
  manufacturer,
}: PersonalizedConsultationProps) {
  const [allergies, setAllergies] = useState<string[]>([]);
  const [conditions, setConditions] = useState<string[]>([]);

  const [personalization, setPersonalization] = useState<PersonalizeResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [inlineKey, setInlineKey] = useState("");
  const [isSubmittingInlineKey, setIsSubmittingInlineKey] = useState(false);
  const [showInlineKeyInput, setShowInlineKeyInput] = useState(false);

  const fetchPersonalization = useCallback(async (keyOverride?: string) => {
    setIsLoading(true);
    setErrorMsg(null);

    let currentAllergies: string[] = [];
    let currentConditions: string[] = [];
    let currentKey = keyOverride !== undefined ? keyOverride : "";

    try {
      const storedAllergies = localStorage.getItem("medlens_user_allergies");
      if (storedAllergies) {
        const parsed = JSON.parse(storedAllergies);
        if (Array.isArray(parsed)) currentAllergies = parsed;
      }

      const storedConditions = localStorage.getItem("medlens_user_conditions");
      if (storedConditions) {
        const parsed = JSON.parse(storedConditions);
        if (Array.isArray(parsed)) currentConditions = parsed;
      }

      if (keyOverride === undefined) {
        const storedKey = getStoredGeminiApiKey();
        if (storedKey) currentKey = storedKey;
      }
    } catch {
      // Storage read fallback
    }

    setAllergies(currentAllergies);
    setConditions(currentConditions);

    try {
      const { data, error } = await personalizeAnalysis({
        analysis_id: analysisId,
        product_name: productName,
        active_ingredients: activeIngredients,
        dosages: dosages,
        manufacturer: manufacturer,
        user_allergies: currentAllergies,
        user_conditions: currentConditions,
        gemini_api_key: currentKey || undefined,
      });

      if (error) {
        setErrorMsg(error.message);
      } else if (data) {
        setPersonalization(data);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Personalization failed");
    } finally {
      setIsLoading(false);
    }
  }, [analysisId, productName, activeIngredients, dosages, manufacturer]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchPersonalization();
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchPersonalization]);

  const handleApplyInlineKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inlineKey.trim()) return;
    setIsSubmittingInlineKey(true);
    try {
      setStoredGeminiApiKey(inlineKey);
      await fetchPersonalization(inlineKey.trim());
      setShowInlineKeyInput(false);
      setInlineKey("");
    } finally {
      setIsSubmittingInlineKey(false);
    }
  };

  const getSafetyBadge = (rating: string) => {
    switch (rating) {
      case "safe":
        return {
          bg: "var(--surface-green)",
          border: "var(--border-green)",
          color: "var(--green)",
          label: "NO CONFLICTS DETECTED",
          icon: "✓",
        };
      case "caution":
        return {
          bg: "var(--surface-amber)",
          border: "var(--border-amber)",
          color: "var(--amber)",
          label: "CLINICAL CAUTION ADVISED",
          icon: "⚠",
        };
      case "high_risk":
      case "contraindicated":
        return {
          bg: "var(--red-dim)",
          border: "var(--border-red)",
          color: "var(--red)",
          label: "CONTRAINDICATED / HIGH RISK",
          icon: "✕",
        };
      default:
        return {
          bg: "var(--surface-alt)",
          border: "var(--border)",
          color: "var(--text-secondary)",
          label: "REVIEW NEEDED",
          icon: "ℹ",
        };
    }
  };

  return (
    <div
      style={{
        backgroundColor: "var(--card-bg)",
        border: "1px solid var(--border)",
        borderRadius: "16px",
        padding: "24px",
        marginBottom: "24px",
        boxShadow: "var(--shadow-sm)",
      }}
    >
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "12px", marginBottom: "16px" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "4px" }}>
            <h2 style={{ fontSize: "20px", fontWeight: 700, color: "var(--text-primary)", margin: 0 }}>
              Personalized Health Check
            </h2>
            <span
              style={{
                fontSize: "12px",
                fontWeight: 600,
                padding: "3px 10px",
                borderRadius: "12px",
                backgroundColor: personalization?.is_ai_enhanced ? "var(--blue-dim)" : "var(--surface-alt)",
                color: personalization?.is_ai_enhanced ? "var(--blue)" : "var(--text-secondary)",
                border: `1px solid ${personalization?.is_ai_enhanced ? "var(--blue-border)" : "var(--border)"}`,
              }}
            >
              {personalization?.is_ai_enhanced ? personalization.model_name || "Gemini AI Enhanced" : "Pharmacopeia Rules"}
            </span>
          </div>
          <p style={{ fontSize: "14px", color: "var(--text-secondary)", margin: 0 }}>
            Checked against your profile ({allergies.length} {allergies.length === 1 ? "allergy" : "allergies"}, {conditions.length} {conditions.length === 1 ? "condition" : "conditions"}).{" "}
            <Link href="/dashboard/profile" style={{ color: "var(--blue)", fontWeight: 600, textDecoration: "none" }}>
              Update profile →
            </Link>
          </p>
        </div>

        {personalization && (
          <div
            style={{
              padding: "8px 14px",
              borderRadius: "10px",
              fontSize: "12.5px",
              fontWeight: 700,
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
              backgroundColor: getSafetyBadge(personalization.overall_safety_rating).bg,
              border: `1px solid ${getSafetyBadge(personalization.overall_safety_rating).border}`,
              color: getSafetyBadge(personalization.overall_safety_rating).color,
              letterSpacing: "0.03em",
            }}
          >
            <span>{getSafetyBadge(personalization.overall_safety_rating).icon}</span>
            <span>{getSafetyBadge(personalization.overall_safety_rating).label}</span>
          </div>
        )}
      </div>

      {isLoading ? (
        <div style={{ padding: "28px", textAlign: "center", color: "var(--text-secondary)", fontSize: "14px" }}>
          <div
            style={{
              display: "inline-block",
              width: "26px",
              height: "26px",
              border: "3px solid var(--border)",
              borderTopColor: "var(--blue)",
              borderRadius: "50%",
              animation: "spin 1s linear infinite",
              marginBottom: "10px",
            }}
          />
          <div>Checking allergies &amp; health conditions...</div>
        </div>
      ) : errorMsg ? (
        <div role="alert" style={{ padding: "14px 16px", backgroundColor: "var(--red-dim)", color: "var(--red)", border: "1px solid var(--border-red)", borderRadius: "10px", fontSize: "14px" }}>
          {errorMsg}
        </div>
      ) : personalization ? (
        <div>
          {/* Executive Summary (full border card, no left accent stripe) */}
          <div
            style={{
              padding: "16px 18px",
              backgroundColor: "var(--surface)",
              borderRadius: "10px",
              border: "1px solid var(--border)",
              marginBottom: "20px",
              fontSize: "14.5px",
              lineHeight: "1.6",
              color: "var(--text-primary)",
            }}
          >
            {personalization.executive_summary}
          </div>

          {/* 2-Column Grid: Allergies & Conditions */}
          <div className="mobile-col" style={{ marginBottom: "20px" }}>
            {/* Allergies Column */}
            <div style={{ border: "1px solid var(--border)", borderRadius: "12px", padding: "18px", backgroundColor: "var(--surface)" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "6px", marginBottom: "12px" }}>
                <h3 style={{ fontSize: "15px", fontWeight: 600, color: "var(--text-primary)", margin: 0 }}>
                  Allergy Check
                </h3>
                <span style={{ fontSize: "12px", color: "var(--text-secondary)" }}>
                  {allergies.join(", ") || "None saved"}
                </span>
              </div>

              {allergies.length === 0 ? (
                <div style={{ fontSize: "13px", color: "var(--text-secondary)", backgroundColor: "var(--card-bg)", padding: "10px 12px", borderRadius: "8px", border: "1px solid var(--border)" }}>
                  No allergies saved in your profile yet.{" "}
                  <Link href="/dashboard/profile" style={{ color: "var(--blue)", fontWeight: 600, textDecoration: "none" }}>
                    Add allergies
                  </Link>
                </div>
              ) : personalization.allergy_matches.length === 0 ? (
                <div style={{ fontSize: "13px", color: "var(--green)", backgroundColor: "var(--surface-green)", border: "1px solid var(--border-green)", padding: "10px 12px", borderRadius: "8px" }}>
                  ✓ No documented allergies conflict with this formulation.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                  {personalization.allergy_matches.map((item, idx) => {
                    const isAlert = item.severity === "high" || item.severity === "moderate";
                    return (
                      <div
                        key={idx}
                        style={{
                          padding: "10px 12px",
                          borderRadius: "8px",
                          backgroundColor: isAlert ? "var(--red-dim)" : "var(--card-bg)",
                          border: `1px solid ${isAlert ? "var(--border-red)" : "var(--border)"}`,
                          fontSize: "13px",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", gap: "8px", marginBottom: "4px" }}>
                          <span style={{ fontWeight: 600, color: isAlert ? "var(--red)" : "var(--text-primary)" }}>
                            {item.allergen}
                          </span>
                          <span
                            style={{
                              fontSize: "11px",
                              fontWeight: 600,
                              padding: "2px 6px",
                              borderRadius: "4px",
                              backgroundColor: isAlert ? "var(--card-bg)" : "var(--surface-alt)",
                              color: isAlert ? "var(--red)" : "var(--text-secondary)",
                            }}
                          >
                            {item.reaction_type}
                          </span>
                        </div>
                        <p style={{ margin: 0, color: "var(--text-secondary)", lineHeight: "1.45" }}>
                          {item.explanation}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Conditions Column */}
            <div style={{ border: "1px solid var(--border)", borderRadius: "12px", padding: "18px", backgroundColor: "var(--surface)" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "6px", marginBottom: "12px" }}>
                <h3 style={{ fontSize: "15px", fontWeight: 600, color: "var(--text-primary)", margin: 0 }}>
                  Condition Compatibility
                </h3>
                <span style={{ fontSize: "12px", color: "var(--text-secondary)" }}>
                  {conditions.join(", ") || "None saved"}
                </span>
              </div>

              {personalization.condition_matches.length === 0 ? (
                <div style={{ fontSize: "13px", color: "var(--text-secondary)", backgroundColor: "var(--card-bg)", padding: "10px 12px", borderRadius: "8px", border: "1px solid var(--border)" }}>
                  {conditions.length === 0 ? (
                    <>
                      No medical conditions saved yet.{" "}
                      <Link href="/dashboard/profile" style={{ color: "var(--blue)", fontWeight: 600, textDecoration: "none" }}>
                        Add conditions
                      </Link>
                    </>
                  ) : (
                    "No condition-specific conflicts flagged."
                  )}
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                  {personalization.condition_matches.map((item, idx) => {
                    let badgeBg = "var(--surface-alt)";
                    let badgeColor = "var(--text-secondary)";
                    let badgeLabel: string = item.compatibility;

                    if (item.compatibility === "beneficial") {
                      badgeBg = "var(--surface-green)";
                      badgeColor = "var(--green)";
                      badgeLabel = "Compatible";
                    } else if (item.compatibility === "caution") {
                      badgeBg = "var(--surface-amber)";
                      badgeColor = "var(--amber)";
                      badgeLabel = "Caution Advised";
                    } else if (item.compatibility === "contraindicated") {
                      badgeBg = "var(--red-dim)";
                      badgeColor = "var(--red)";
                      badgeLabel = "Contraindicated";
                    }

                    return (
                      <div
                        key={idx}
                        style={{
                          padding: "10px 12px",
                          borderRadius: "8px",
                          backgroundColor: "var(--card-bg)",
                          border: "1px solid var(--border)",
                          fontSize: "13px",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
                          <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{item.condition}</span>
                          <span style={{ fontSize: "11px", fontWeight: 600, padding: "2px 8px", borderRadius: "4px", backgroundColor: badgeBg, color: badgeColor }}>
                            {badgeLabel}
                          </span>
                        </div>
                        <p style={{ margin: 0, color: "var(--text-secondary)", lineHeight: "1.45" }}>{item.clinical_note}</p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Dosage & Timing Advisory */}
          {personalization.tailored_dosage_advice && (
            <div
              style={{
                backgroundColor: "var(--surface-green)",
                border: "1px solid var(--border-green)",
                borderRadius: "10px",
                padding: "14px 18px",
                marginBottom: "20px",
                fontSize: "13.5px",
                color: "var(--green)",
              }}
            >
              <strong>Timing &amp; Adherence Note:</strong> {personalization.tailored_dosage_advice}
            </div>
          )}

          {/* Precautions & Doctor Questions */}
          <div className="mobile-col" style={{ marginBottom: "16px" }}>
            <div>
              <h4 style={{ fontSize: "13.5px", fontWeight: 600, color: "var(--text-primary)", marginBottom: "8px" }}>
                Key Precautions
              </h4>
              <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "13px", color: "var(--text-secondary)", lineHeight: "1.6" }}>
                {personalization.personalized_precautions.map((prec, i) => (
                  <li key={i}>{prec}</li>
                ))}
              </ul>
            </div>

            <div>
              <h4 style={{ fontSize: "13.5px", fontWeight: 600, color: "var(--text-primary)", marginBottom: "8px" }}>
                Questions to Ask Your Doctor
              </h4>
              <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "13px", color: "var(--text-secondary)", lineHeight: "1.6" }}>
                {personalization.questions_for_doctor.map((q, i) => (
                  <li key={i}>{q}</li>
                ))}
              </ul>
            </div>
          </div>

          {/* Optional BYOK Gemini Banner */}
          {!personalization.is_ai_enhanced && (
            <div
              style={{
                backgroundColor: "var(--surface)",
                border: "1px dashed var(--border)",
                borderRadius: "10px",
                padding: "14px 18px",
                marginTop: "16px",
                fontSize: "13px",
                color: "var(--text-secondary)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
                <div>
                  <strong style={{ color: "var(--text-primary)" }}>Want deeper AI cross-reactivity analysis?</strong>{" "}
                  Connect your optional Gemini API key in your browser.
                </div>
                {!showInlineKeyInput && (
                  <button
                    type="button"
                    onClick={() => setShowInlineKeyInput(true)}
                    style={{
                      backgroundColor: "var(--blue)",
                      color: "#ffffff",
                      border: "none",
                      padding: "8px 14px",
                      borderRadius: "8px",
                      fontWeight: 600,
                      cursor: "pointer",
                      fontSize: "12.5px",
                    }}
                  >
                    Connect Gemini Key
                  </button>
                )}
              </div>

              {showInlineKeyInput && (
                <form onSubmit={(e) => void handleApplyInlineKey(e)} style={{ marginTop: "12px", display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                  <input
                    type="password"
                    aria-label="Google Gemini API Key"
                    placeholder="Enter Gemini API Key"
                    value={inlineKey}
                    onChange={(e) => setInlineKey(e.target.value)}
                    style={{
                      flex: "1 1 220px",
                      padding: "8px 12px",
                      borderRadius: "8px",
                      border: "1px solid var(--border)",
                      backgroundColor: "var(--input-bg)",
                      color: "var(--text-primary)",
                      fontSize: "13px",
                      fontFamily: "var(--font-mono)",
                    }}
                  />
                  <button
                    type="submit"
                    disabled={isSubmittingInlineKey || !inlineKey.trim()}
                    style={{
                      backgroundColor: "var(--blue)",
                      color: "#ffffff",
                      border: "none",
                      padding: "8px 16px",
                      borderRadius: "8px",
                      fontWeight: 600,
                      cursor: isSubmittingInlineKey || !inlineKey.trim() ? "not-allowed" : "pointer",
                      fontSize: "13px",
                    }}
                  >
                    {isSubmittingInlineKey ? "Analyzing..." : "Analyze"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowInlineKeyInput(false)}
                    style={{
                      backgroundColor: "transparent",
                      color: "var(--text-secondary)",
                      border: "1px solid var(--border)",
                      padding: "8px 12px",
                      borderRadius: "8px",
                      cursor: "pointer",
                      fontSize: "13px",
                    }}
                  >
                    Cancel
                  </button>
                </form>
              )}
            </div>
          )}

          <div style={{ marginTop: "14px", fontSize: "11.5px", color: "var(--text-muted)", fontStyle: "italic" }}>
            {personalization.disclaimer}
          </div>
        </div>
      ) : null}
    </div>
  );
}
