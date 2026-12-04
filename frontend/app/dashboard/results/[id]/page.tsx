"use client";

import React, { useEffect, useState, useCallback } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import ProductOverview from "@/components/report/ProductOverview";
import IngredientCard from "@/components/report/IngredientCard";
import ExcipientCollapse from "@/components/report/ExcipientCollapse";
import SafetyModule from "@/components/report/SafetyModule";
import PersonalizedConsultation from "@/components/report/PersonalizedConsultation";
import AIStreamingConsultant from "@/components/report/AIStreamingConsultant";
import VoiceReadout from "@/components/results/VoiceReadout";
import SaltConfirmationBar from "@/components/report/SaltConfirmationBar";
import { ScrollReveal } from "@/components/ScrollReveal";
import { downloadStructuredReport } from "@/lib/reportExport";
import { useAuth } from "@/context/AuthContext";
import { getAnalysis, checkInteractions, AnalysisResponse, InteractionRecord } from "@/lib/api";
import {
  getSavedDailyMedications,
  isMedicationInDailyList,
  toggleDailyMedication,
} from "@/lib/firebaseSync";
import {
  resolveMedicationSalts,
  toIngredientId,
  formatSaltName,
  findDuplicateActiveSalts,
  findAllergyConflict,
  buildDailyMedicationLabel,
  filterOtherDailyMedications,
  DuplicateTherapyWarning,
} from "@/lib/medications";

function computeAllergyMatches(data: AnalysisResponse, userAllergies: string[]) {
  const matches: { ingredient: string; allergy: string }[] = [];
  const allIngredients = Array.from(
    new Set([
      ...data.active_ingredients.map((a) => a.canonical_name),
      ...data.inactive_ingredients.map((e) => e.canonical_name),
    ])
  );

  for (const allergy of userAllergies) {
    const al = allergy.trim();
    if (!al) continue;
    for (const ing of allIngredients) {
      const conflictLabel = findAllergyConflict(ing, al);
      if (conflictLabel) {
        matches.push({ ingredient: conflictLabel, allergy });
        break;
      }
    }
  }
  return matches;
}

export default function ResultsPage() {
  const params = useParams();
  const id = typeof params?.id === "string" ? params.id : Array.isArray(params?.id) ? params.id[0] : "demo-scan";
  const { user } = useAuth();

  const [sourceImage, setSourceImage] = useState<string | null>(null);
  const [report, setReport] = useState<AnalysisResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [userAllergies, setUserAllergies] = useState<string[]>([]);
  const [userConditions, setUserConditions] = useState<string[]>([]);
  const [dailyMeds, setDailyMeds] = useState<string[]>([]);
  const [isUpdatingDailyMeds, setIsUpdatingDailyMeds] = useState(false);
  const [dailyMedNotice, setDailyMedNotice] = useState<string | null>(null);
  const [matchedAllergies, setMatchedAllergies] = useState<{ ingredient: string; allergy: string }[]>([]);
  const [medInteractions, setMedInteractions] = useState<InteractionRecord[]>([]);
  const [duplicateSalts, setDuplicateSalts] = useState<DuplicateTherapyWarning[]>([]);

  const recomputeSafetyChecks = useCallback(
    async (
      data: AnalysisResponse,
      allergiesList: string[],
      medicationsList: string[],
      signal?: AbortSignal
    ) => {
      setMatchedAllergies(computeAllergyMatches(data, allergiesList));

      const otherMeds = filterOtherDailyMedications(medicationsList, data.product.detected_name);
      if (otherMeds.length > 0) {
        const scannedSalts = data.active_ingredients.flatMap((ing) =>
          resolveMedicationSalts(ing.canonical_name)
        );
        const medEntries = [
          { name: data.product.detected_name || "This medicine", salts: scannedSalts },
          ...otherMeds.map((medName) => ({
            name: medName,
            salts: resolveMedicationSalts(medName),
          })),
        ];

        setDuplicateSalts(findDuplicateActiveSalts(medEntries));

        const uniqueIds = Array.from(
          new Set(medEntries.flatMap((entry) => entry.salts.map((s) => toIngredientId(s))))
        );
        if (uniqueIds.length >= 2) {
          const { data: intData } = await checkInteractions(uniqueIds, signal);
          if (signal?.aborted) return;
          if (intData && intData.length > 0) {
            setMedInteractions(intData);
          } else {
            setMedInteractions([]);
          }
        } else {
          setMedInteractions([]);
        }
      } else {
        setDuplicateSalts([]);
        setMedInteractions([]);
      }
    },
    []
  );

  const loadReport = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true);
    setFetchError(null);

    let storedAllergies: string[] = [];
    let storedConditions: string[] = [];
    let storedMedications: string[] = [];

    try {
      const a = localStorage.getItem("medlens_user_allergies");
      if (a) {
        const parsed = JSON.parse(a);
        if (Array.isArray(parsed)) storedAllergies = parsed;
      }
      const c = localStorage.getItem("medlens_user_conditions");
      if (c) {
        const parsed = JSON.parse(c);
        if (Array.isArray(parsed)) storedConditions = parsed;
      }
      storedMedications = getSavedDailyMedications();
      const img = sessionStorage.getItem(`scanned_image_${id}`);
      setSourceImage(img);
    } catch {
      // Storage fallback
    }

    setUserAllergies(storedAllergies);
    setUserConditions(storedConditions);
    setDailyMeds(storedMedications);

    const { data, error } = await getAnalysis(id, signal);
    if (signal?.aborted) return;
    if (error) {
      if (error.error_code !== "ERR_ABORTED") setFetchError(error.message);
    } else if (data) {
      setReport(data);
      await recomputeSafetyChecks(data, storedAllergies, storedMedications, signal);
    }
    setIsLoading(false);
  }, [id, recomputeSafetyChecks]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void loadReport(controller.signal);
    }, 0);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [loadReport]);

  const currentDailyMedLabel = report
    ? buildDailyMedicationLabel(
        report.product.detected_name,
        report.active_ingredients.map((a) => a.canonical_name)
      )
    : "";
  const isInDailyMeds = Boolean(
    currentDailyMedLabel && isMedicationInDailyList(currentDailyMedLabel, dailyMeds)
  );

  const handleToggleDailyMed = async () => {
    if (!report || !currentDailyMedLabel || isUpdatingDailyMeds) return;
    setIsUpdatingDailyMeds(true);
    try {
      const { medications, added } = await toggleDailyMedication(currentDailyMedLabel, user?.uid);
      setDailyMeds(medications);
      setDailyMedNotice(
        added
          ? `Added "${currentDailyMedLabel}" to your Daily Medications.`
          : `Removed "${currentDailyMedLabel}" from your Daily Medications.`
      );
      await recomputeSafetyChecks(report, userAllergies, medications);
    } finally {
      setIsUpdatingDailyMeds(false);
    }
  };

  const excipients =
    report?.inactive_ingredients.map((ing) => ({
      name: ing.canonical_name,
      purpose: ing.explanation,
    })) ?? [];

  return (
    <div style={{ minHeight: "100%", backgroundColor: "var(--surface)", display: "flex", flexDirection: "column" }}>
      <div style={{ flex: 1, padding: "28px 24px 80px", position: "relative" }}>
        <div style={{ maxWidth: "896px", margin: "0 auto" }}>
          {/* Top Action Bar */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "24px" }} className="print-hide">
            <Link
              href="/dashboard/scan"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                color: "var(--blue)",
                fontWeight: 600,
                fontSize: "14px",
                minHeight: "44px",
                textDecoration: "none",
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <line x1="19" y1="12" x2="5" y2="12" />
                <polyline points="12 19 5 12 12 5" />
              </svg>
              <span>Back to Scanner</span>
            </Link>

            <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
              {report && currentDailyMedLabel && (
                <button
                  type="button"
                  aria-pressed={isInDailyMeds}
                  disabled={isUpdatingDailyMeds}
                  onClick={() => void handleToggleDailyMed()}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    backgroundColor: isInDailyMeds ? "var(--surface-green)" : "var(--surface-blue)",
                    color: isInDailyMeds ? "var(--green)" : "var(--blue)",
                    padding: "8px 14px",
                    minHeight: "44px",
                    borderRadius: "8px",
                    border: `1px solid ${isInDailyMeds ? "var(--border-green)" : "var(--blue-border)"}`,
                    fontWeight: 600,
                    fontSize: "13.5px",
                    cursor: isUpdatingDailyMeds ? "not-allowed" : "pointer",
                  }}
                >
                  {isInDailyMeds ? "✓ In Daily Medications" : "+ Add to My Daily Medications"}
                </button>
              )}

              {report && (
                <button
                  type="button"
                  onClick={() =>
                    downloadStructuredReport(report, {
                      allergyMatches: matchedAllergies,
                      duplicateSalts,
                      medInteractions,
                    })
                  }
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "8px",
                    backgroundColor: "var(--card-bg)",
                    color: "var(--text-primary)",
                    padding: "8px 16px",
                    minHeight: "44px",
                    borderRadius: "8px",
                    border: "1px solid var(--border)",
                    fontWeight: 600,
                    fontSize: "13.5px",
                    cursor: "pointer",
                    boxShadow: "var(--shadow-sm)",
                  }}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="7 10 12 15 17 10" />
                    <line x1="12" y1="15" x2="12" y2="3" />
                  </svg>
                  <span>Download Report</span>
                </button>
              )}
            </div>
          </div>

          {dailyMedNotice && (
            <div
              role="status"
              className="print-hide"
              style={{
                marginBottom: "18px",
                padding: "10px 16px",
                borderRadius: "10px",
                backgroundColor: "var(--surface-blue)",
                border: "1px solid var(--blue-border)",
                color: "var(--blue)",
                fontSize: "13px",
                fontWeight: 600,
              }}
            >
              {dailyMedNotice}
            </div>
          )}

          {/* Loading State */}
          {isLoading && (
            <div style={{ backgroundColor: "var(--card-bg)", borderRadius: "16px", padding: "48px", textAlign: "center", border: "1px solid var(--border)", marginBottom: "32px" }}>
              <div style={{ width: "44px", height: "44px", borderRadius: "50%", border: "3px solid var(--blue)", borderTopColor: "transparent", margin: "0 auto 16px", animation: "spin 0.8s linear infinite" }} />
              <p style={{ color: "var(--text-secondary)", fontSize: "15.5px" }}>Loading clinical safety report...</p>
            </div>
          )}

          {/* Error State */}
          {!isLoading && fetchError && (
            <div role="alert" style={{ backgroundColor: "var(--card-bg)", borderRadius: "16px", padding: "40px 24px", textAlign: "center", border: "1px solid var(--border-red)", marginBottom: "32px" }}>
              <p style={{ color: "var(--red)", fontWeight: 700, marginBottom: "8px", fontSize: "18px" }}>Failed to load report</p>
              <p style={{ color: "var(--text-secondary)", marginBottom: "24px", fontSize: "14px" }}>{fetchError}</p>
              <button type="button" onClick={() => void loadReport()} className="btn-primary" style={{ padding: "10px 24px" }}>
                Retry
              </button>
            </div>
          )}

          {/* Clinical Report (Ordered by Patient Safety Priority) */}
          {!isLoading && report && (
            <>
              {/* 1. Critical Patient Allergy Warning (Only when user's actual saved allergies match) */}
              {matchedAllergies.length > 0 && (
                <div
                  role="alert"
                  style={{
                    marginBottom: "24px",
                    padding: "20px 24px",
                    backgroundColor: "var(--red-dim)",
                    border: "2px solid var(--red)",
                    borderRadius: "16px",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", gap: "16px" }}>
                    <div
                      style={{
                        width: "40px",
                        height: "40px",
                        backgroundColor: "var(--red)",
                        borderRadius: "10px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                        color: "#ffffff",
                      }}
                    >
                      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                        <line x1="12" y1="9" x2="12" y2="13" />
                        <line x1="12" y1="17" x2="12.01" y2="17" />
                      </svg>
                    </div>
                    <div>
                      <h2 style={{ fontSize: "17px", fontWeight: 700, color: "var(--red)", marginBottom: "6px" }}>
                        Allergy Conflict Detected
                      </h2>
                      <p style={{ fontSize: "14px", color: "var(--text-primary)", marginBottom: "10px", lineHeight: "1.5" }}>
                        This medication contains ingredients that match your saved allergy profile:
                      </p>
                      <ul style={{ margin: 0, paddingLeft: "20px", fontSize: "14px", color: "var(--red)", fontWeight: 600 }}>
                        {matchedAllergies.map((m, idx) => (
                          <li key={idx} style={{ marginBottom: "4px" }}>
                            <strong>{m.ingredient}</strong> matches your documented allergy to <strong>{m.allergy}</strong>.
                          </li>
                        ))}
                      </ul>
                      <p style={{ fontSize: "13px", color: "var(--text-secondary)", marginTop: "10px", marginBottom: 0 }}>
                        <strong>Next Step:</strong> Do not take this medicine before confirming with your prescribing doctor or pharmacist.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* 1b. Current Daily Medication Interaction & Duplicate Salt Warnings */}
              {(duplicateSalts.length > 0 || medInteractions.length > 0) && (
                <div
                  role="alert"
                  style={{
                    marginBottom: "24px",
                    padding: "20px 24px",
                    backgroundColor: "var(--surface-amber)",
                    border: "1.5px solid var(--amber)",
                    borderRadius: "16px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "10px" }}>
                    <h2 style={{ fontSize: "16.5px", fontWeight: 700, color: "var(--amber)", margin: 0 }}>
                      Interaction Alert With Your Current Daily Medications
                    </h2>
                    <Link
                      href="/dashboard/profile"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        minHeight: "44px",
                        fontSize: "12.5px",
                        fontWeight: 600,
                        color: "var(--blue)",
                        textDecoration: "none",
                      }}
                    >
                      Manage daily meds →
                    </Link>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                    {duplicateSalts.map((dup) => (
                      <div key={dup.salt} style={{ backgroundColor: "var(--card-bg)", border: "1px solid var(--border-red)", borderRadius: "10px", padding: "12px 14px", fontSize: "13.5px", color: "var(--text-primary)" }}>
                        <strong style={{ color: "var(--red)" }}>Duplicate Active Salt ({dup.salt}):</strong> Found in both {dup.medications.join(" and ")}. Avoid overlapping doses without physician guidance.
                      </div>
                    ))}
                    {medInteractions.map((inter, idx) => (
                      <div key={idx} style={{ backgroundColor: "var(--card-bg)", border: "1px solid var(--border-amber)", borderRadius: "10px", padding: "12px 14px", fontSize: "13.5px", color: "var(--text-primary)" }}>
                        <div style={{ fontWeight: 700, marginBottom: "4px" }}>
                          {formatSaltName(inter.ingredient_a)} + {formatSaltName(inter.ingredient_b)}{" "}
                          <span style={{ fontSize: "11px", textTransform: "uppercase", color: "var(--amber)", marginLeft: "6px" }}>
                            ({inter.severity})
                          </span>
                        </div>
                        <div style={{ color: "var(--text-secondary)", lineHeight: 1.5 }}>{inter.clinical_effect}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 2. Product Overview (with 4-metric confidence breakdown & optional matching thumbnail) */}
              <ProductOverview
                name={report.product.detected_name}
                manufacturer={report.product.manufacturer ?? "Unknown Manufacturer"}
                dosageForm={report.product.dosage_form}
                confidence={report.confidence.identity_confidence}
                confidenceDetails={report.confidence}
                sourceImage={sourceImage}
                batchNumber={report.batch_number ?? report.product.batch_number}
                expiryDate={report.expiry_date ?? report.product.expiry_date}
                regulatorySchedule={report.regulatory_schedule ?? report.product.regulatory_schedule}
                isExpired={report.is_expired ?? report.product.is_expired}
              />

              {/* 2b. Inline Salt & Strength Re-Verification (P1) */}
              <SaltConfirmationBar
                analysisId={id}
                initialStatus={report.status}
                productName={report.product.detected_name}
                activeIngredients={report.active_ingredients}
                onConfirmed={(updated) => {
                  setReport(updated);
                  void recomputeSafetyChecks(updated, userAllergies, dailyMeds);
                }}
              />

              {/* 3. Safety Warnings & Purpose (Critical warnings elevated above AI chat) */}
              <div style={{ marginBottom: "24px" }}>
                <SafetyModule profile={report.safety_profile} />
              </div>

              {/* 4. Personalized Allergy & Condition Check */}
              <PersonalizedConsultation
                analysisId={id}
                productName={report.product.detected_name}
                activeIngredients={report.active_ingredients.map((a) => a.canonical_name)}
                dosages={report.active_ingredients.map((a) => a.strength.raw_text)}
                manufacturer={report.product.manufacturer}
              />

              {/* 5. Vernacular Spoken Readout */}
              <div style={{ marginBottom: "28px" }} className="print-hide">
                <VoiceReadout report={report} />
              </div>

              {/* 6. Active Salts & Inactive Excipients */}
              <ScrollReveal variant="fade-up">
                <h2 style={{ fontSize: "20px", fontWeight: 700, color: "var(--text-primary)", marginBottom: "16px" }}>
                  Active Pharmaceutical Ingredients
                </h2>
                <div style={{ display: "flex", flexDirection: "column", gap: "16px", marginBottom: "24px" }}>
                  {report.active_ingredients.map((ingredient, idx) => (
                    <IngredientCard
                      key={idx}
                      canonical_name={ingredient.canonical_name}
                      raw_label_text={ingredient.raw_label_text}
                      strength={ingredient.strength.raw_text}
                      numeric_value={ingredient.strength.numeric_value}
                      unit={ingredient.strength.unit}
                      role={ingredient.role}
                      confidence={ingredient.confidence}
                      explanation={ingredient.explanation}
                      therapeutic_purpose={ingredient.therapeutic_purpose}
                      evidence_sources={ingredient.evidence_sources}
                    />
                  ))}
                </div>
              </ScrollReveal>

              <div style={{ marginBottom: "28px" }}>
                <ExcipientCollapse ingredients={excipients} />
              </div>

              {/* 7. Uncertainties */}
              {report.uncertainties && report.uncertainties.length > 0 && (
                <div
                  style={{
                    backgroundColor: "var(--surface-amber)",
                    border: "1px solid var(--border-amber)",
                    borderRadius: "12px",
                    padding: "16px 20px",
                    marginBottom: "24px",
                  }}
                >
                  <h3 style={{ fontWeight: 700, color: "var(--amber)", marginBottom: "8px", fontSize: "14px" }}>
                    Items to Double-Check on Physical Packaging
                  </h3>
                  <ul style={{ paddingLeft: "20px", margin: 0, color: "var(--text-primary)", fontSize: "14px", display: "flex", flexDirection: "column", gap: "4px" }}>
                    {report.uncertainties.map((u, i) => (
                      <li key={i}>{u}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* 8. Unified Patient-Friendly Q&A Assistant */}
              <AIStreamingConsultant
                productName={report.product.detected_name}
                activeIngredients={report.active_ingredients.map((a) => a.canonical_name)}
                dosages={report.active_ingredients.map((a) => a.strength.raw_text)}
                userAllergies={userAllergies}
                userConditions={userConditions}
              />

              {/* 9. Reassuring Next-Step Actions */}
              <div
                className="print-hide"
                style={{
                  backgroundColor: "var(--card-bg)",
                  border: "1px solid var(--border)",
                  borderRadius: "14px",
                  padding: "20px 24px",
                  marginBottom: "20px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "16px",
                }}
              >
                <div>
                  <h3 style={{ fontSize: "15.5px", fontWeight: 700, color: "var(--text-primary)", margin: "0 0 4px 0" }}>
                    Need to compare substitutes or check another strip?
                  </h3>
                  <p style={{ fontSize: "13px", color: "var(--text-secondary)", margin: 0 }}>
                    Show this downloaded summary to your pharmacist or doctor before changing medications.
                  </p>
                </div>
                <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                  <Link href="/dashboard/compare" className="btn-secondary" style={{ padding: "10px 16px", minHeight: "44px", fontSize: "13.5px", textDecoration: "none" }}>
                    Compare Brands
                  </Link>
                  <Link href="/dashboard/scan" className="btn-primary" style={{ padding: "10px 16px", minHeight: "44px", fontSize: "13.5px", textDecoration: "none" }}>
                    Scan Another
                  </Link>
                </div>
              </div>

              {/* 10. Limitations & Audit Digest */}
              {report.limitations && report.limitations.length > 0 && (
                <div style={{ backgroundColor: "var(--surface-alt)", border: "1px solid var(--border)", borderRadius: "12px", padding: "16px 20px", marginBottom: "14px" }}>
                  <h4 style={{ fontWeight: 600, color: "var(--text-secondary)", marginBottom: "8px", fontSize: "12.5px", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                    Informational Boundaries
                  </h4>
                  <ul style={{ paddingLeft: "20px", margin: 0, color: "var(--text-secondary)", fontSize: "13px", display: "flex", flexDirection: "column", gap: "4px" }}>
                    {report.limitations.map((l, i) => (
                      <li key={i}>{l}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div
                style={{
                  backgroundColor: "var(--surface-alt)",
                  border: "1px solid var(--border)",
                  borderRadius: "10px",
                  padding: "12px 16px",
                  fontSize: "11.5px",
                  color: "var(--text-muted)",
                  fontFamily: "var(--font-mono)",
                  textAlign: "center",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                Verification Digest: {report.audit_hash}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
