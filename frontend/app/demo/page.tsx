"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import ProductOverview from "@/components/report/ProductOverview";
import SafetyModule from "@/components/report/SafetyModule";
import IngredientCard from "@/components/report/IngredientCard";
import ExcipientCollapse from "@/components/report/ExcipientCollapse";
import VoiceReadout from "@/components/results/VoiceReadout";
import { AnalysisResponse } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

interface DemoEntry {
  id: string;
  label: string;
  image: string;
  report: AnalysisResponse;
}

const DEMO_REPORTS: DemoEntry[] = [
  {
    id: "augmentin-625",
    label: "Augmentin 625 Duo",
    image: "/samples/augmentin_625.jpg",
    report: {
      analysis_id: "demo-augmentin-625",
      status: "verified",
      processing_time_ms: 820,
      confidence: {
        ocr_quality: 0.94,
        extraction_quality: 0.96,
        identity_confidence: 0.98,
        evidence_coverage: 0.95,
      },
      product: {
        id: "augmentin-625",
        detected_name: "Augmentin 625 Duo",
        dosage_form: "Film-coated Tablet",
        manufacturer: "GlaxoSmithKline Pharmaceuticals",
        is_verified: true,
      },
      active_ingredients: [
        {
          canonical_name: "Amoxicillin",
          raw_label_text: "Amoxicillin Trihydrate IP eq. to Amoxicillin 500 mg",
          strength: { raw_text: "500 mg", numeric_value: 500, unit: "mg" },
          role: "active",
          confidence: 0.98,
          explanation:
            "A broad-spectrum beta-lactam (penicillin-class) antibiotic that stops susceptible bacteria from building cell walls.",
          therapeutic_purpose: "Treats bacterial respiratory, sinus, urinary, and skin infections.",
          evidence_sources: [
            { name: "DailyMed (NIH)", url: "https://dailymed.nlm.nih.gov" },
            { name: "PubChem", url: "https://pubchem.ncbi.nlm.nih.gov" },
          ],
        },
        {
          canonical_name: "Clavulanic Acid",
          raw_label_text: "Potassium Clavulanate Diluted IP eq. to Clavulanic Acid 125 mg",
          strength: { raw_text: "125 mg", numeric_value: 125, unit: "mg" },
          role: "active",
          confidence: 0.97,
          explanation:
            "A beta-lactamase inhibitor that blocks bacterial resistance enzymes so amoxicillin stays effective.",
          therapeutic_purpose: "Protects amoxicillin against beta-lactamase producing bacteria.",
          evidence_sources: [
            { name: "OpenFDA", url: "https://open.fda.gov" },
            { name: "WHO Essential Medicines", url: "https://www.who.int" },
          ],
        },
      ],
      inactive_ingredients: [
        {
          canonical_name: "Titanium Dioxide",
          raw_label_text: "Titanium Dioxide IP",
          strength: { raw_text: "q.s.", unit: "" },
          role: "inactive",
          confidence: 0.92,
          explanation: "Film-coating opacifier and white pigment.",
          therapeutic_purpose: "Tablet film protection",
          evidence_sources: [],
        },
        {
          canonical_name: "Microcrystalline Cellulose",
          raw_label_text: "Excipients q.s.",
          strength: { raw_text: "q.s.", unit: "" },
          role: "inactive",
          confidence: 0.9,
          explanation: "Standard pharmaceutical binder for tablet compression.",
          therapeutic_purpose: "Tablet binder",
          evidence_sources: [],
        },
      ],
      safety_profile: {
        purpose_summary:
          "Prescription antibiotic combination containing Amoxicillin (500 mg) and Clavulanic Acid (125 mg) for bacterial infections.",
        contraindications: [
          "History of serious hypersensitivity or anaphylaxis to penicillins or cephalosporins.",
          "History of amoxicillin-clavulanate associated cholestatic jaundice or hepatic dysfunction.",
        ],
        precautions: [
          "Complete the full prescribed course even if symptoms improve early.",
          "Take at the start of a meal to reduce stomach upset and improve absorption.",
          "Dose adjustment may be required in moderate-to-severe kidney impairment.",
        ],
        adverse_effects: ["Mild diarrhea", "Nausea", "Skin rash", "Abdominal discomfort"],
      },
      uncertainties: [],
      audit_hash: "sha256:demo-augmentin-625-9f8e7d6c5b4a3210",
      sources: [
        { name: "DailyMed (NIH)", url: "https://dailymed.nlm.nih.gov" },
        { name: "OpenFDA", url: "https://open.fda.gov" },
      ],
      limitations: [
        "Informational packaging breakdown only; does not replace physician or pharmacist guidance.",
      ],
    },
  },
  {
    id: "dolo-650",
    label: "Dolo 650",
    image: "/samples/dolo_650.jpg",
    report: {
      analysis_id: "demo-dolo-650",
      status: "verified",
      processing_time_ms: 640,
      confidence: {
        ocr_quality: 0.97,
        extraction_quality: 0.98,
        identity_confidence: 0.99,
        evidence_coverage: 0.96,
      },
      product: {
        id: "dolo-650",
        detected_name: "Dolo 650",
        dosage_form: "Uncoated Tablet",
        manufacturer: "Micro Labs Ltd",
        is_verified: true,
      },
      active_ingredients: [
        {
          canonical_name: "Paracetamol",
          raw_label_text: "Paracetamol IP 650 mg",
          strength: { raw_text: "650 mg", numeric_value: 650, unit: "mg" },
          role: "active",
          confidence: 0.99,
          explanation:
            "Also known internationally as Acetaminophen. Acts on pain and temperature regulation pathways in the central nervous system.",
          therapeutic_purpose: "Reduces fever and relieves mild-to-moderate pain (headache, body ache).",
          evidence_sources: [
            { name: "OpenFDA", url: "https://open.fda.gov" },
            { name: "Indian Pharmacopoeia (IP)", url: "https://www.ipc.gov.in" },
          ],
        },
      ],
      inactive_ingredients: [
        {
          canonical_name: "Maize Starch & Magnesium Stearate",
          raw_label_text: "Excipients q.s.",
          strength: { raw_text: "q.s.", unit: "" },
          role: "inactive",
          confidence: 0.91,
          explanation: "Disintegrant and lubricant used during tablet pressing.",
          therapeutic_purpose: "Tablet formulation",
          evidence_sources: [],
        },
      ],
      safety_profile: {
        purpose_summary:
          "Single-ingredient analgesic and antipyretic containing Paracetamol (650 mg) for fever and everyday pain relief.",
        contraindications: [
          "Severe active liver disease or acute hepatic failure.",
          "Known hypersensitivity to paracetamol / acetaminophen.",
        ],
        precautions: [
          "Avoid taking alongside other combination cold or pain tablets that also contain Paracetamol (duplicate therapy risk).",
          "Limit alcohol intake while taking paracetamol to protect liver health.",
        ],
        adverse_effects: ["Rare nausea", "Allergic skin reaction (rare)", "Liver enzyme elevation at excess doses"],
      },
      uncertainties: [],
      audit_hash: "sha256:demo-dolo-650-4a3b2c1d0e9f8a7b",
      sources: [{ name: "OpenFDA", url: "https://open.fda.gov" }],
      limitations: [
        "Informational packaging breakdown only; check total daily Paracetamol dose across all medications.",
      ],
    },
  },
  {
    id: "telma-40",
    label: "Telma 40",
    image: "/samples/telma_40.jpg",
    report: {
      analysis_id: "demo-telma-40",
      status: "verified",
      processing_time_ms: 780,
      confidence: {
        ocr_quality: 0.91,
        extraction_quality: 0.95,
        identity_confidence: 0.97,
        evidence_coverage: 0.95,
      },
      product: {
        id: "telma-40",
        detected_name: "Telma 40",
        dosage_form: "Tablet",
        manufacturer: "Glenmark Pharmaceuticals",
        is_verified: true,
      },
      active_ingredients: [
        {
          canonical_name: "Telmisartan",
          raw_label_text: "Telmisartan IP 40 mg",
          strength: { raw_text: "40 mg", numeric_value: 40, unit: "mg" },
          role: "active",
          confidence: 0.97,
          explanation:
            "An angiotensin II receptor blocker (ARB) that relaxes blood vessels to lower arterial blood pressure.",
          therapeutic_purpose: "Manages hypertension and reduces cardiovascular risk.",
          evidence_sources: [
            { name: "DailyMed (NIH)", url: "https://dailymed.nlm.nih.gov" },
            { name: "PubChem", url: "https://pubchem.ncbi.nlm.nih.gov" },
          ],
        },
      ],
      inactive_ingredients: [
        {
          canonical_name: "Sorbitol & Meglumine",
          raw_label_text: "Excipients q.s.",
          strength: { raw_text: "q.s.", unit: "" },
          role: "inactive",
          confidence: 0.9,
          explanation: "Solubilizer and moisture-sensitive tablet carrier.",
          therapeutic_purpose: "Tablet stability",
          evidence_sources: [],
        },
      ],
      safety_profile: {
        purpose_summary:
          "Once-daily blood pressure medication containing Telmisartan (40 mg), an angiotensin II receptor blocker (ARB).",
        contraindications: [
          "Pregnancy (boxed warning: can cause fetal injury or death when used during pregnancy).",
          "Co-administration with aliskiren in patients with diabetes.",
        ],
        precautions: [
          "Keep tablets in their sealed blister pocket until right before use (sensitive to moisture).",
          "Monitor blood pressure, kidney function, and serum potassium periodically.",
        ],
        adverse_effects: ["Dizziness on standing", "Upper respiratory discomfort", "Elevated potassium"],
      },
      uncertainties: [],
      audit_hash: "sha256:demo-telma-40-7c6d5e4f3a2b1c0d",
      sources: [{ name: "DailyMed (NIH)", url: "https://dailymed.nlm.nih.gov" }],
      limitations: [
        "Informational packaging breakdown only; never stop blood pressure medication without physician supervision.",
      ],
    },
  },
];

type SimulatedCondition = "none" | "penicillin" | "pregnancy" | "liver";

export default function DemoReportPage() {
  const { user } = useAuth();
  const [selectedId, setSelectedId] = useState<string>("augmentin-625");
  const [simProfile, setSimProfile] = useState<SimulatedCondition>("none");

  const current = DEMO_REPORTS.find((d) => d.id === selectedId) || DEMO_REPORTS[0];
  const report = current.report;
  const scannerHref = user ? "/dashboard/scan" : "/login?redirect=/dashboard/scan";

  const getSimulatedWarning = (): { title: string; detail: string } | null => {
    if (simProfile === "penicillin" && report.product.detected_name.includes("Augmentin")) {
      return {
        title: "Allergy Conflict Detected: Penicillin",
        detail:
          "Augmentin 625 Duo contains Amoxicillin (a penicillin-class antibiotic). Do not take this medicine if you have a documented Penicillin allergy.",
      };
    }
    if (simProfile === "pregnancy" && report.product.detected_name.includes("Telma")) {
      return {
        title: "Pregnancy Boxed Warning: Telmisartan",
        detail:
          "Telmisartan (ARB) is contraindicated during pregnancy due to fetal toxicity risk. Contact your doctor immediately for safer alternatives.",
      };
    }
    if (simProfile === "liver" && report.product.detected_name.includes("Dolo")) {
      return {
        title: "Hepatic Caution: Paracetamol 650 mg",
        detail:
          "Patients with severe liver impairment should limit total daily Paracetamol intake and confirm safe dosing intervals with a physician.",
      };
    }
    return null;
  };

  const simWarning = getSimulatedWarning();
  const excipients = report.inactive_ingredients.map((ing) => ({
    name: ing.canonical_name,
    purpose: ing.explanation,
  }));

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", backgroundColor: "var(--surface)" }}>
      <Navbar />

      <main id="main-content" tabIndex={-1} style={{ flex: 1, paddingTop: "96px", paddingBottom: "72px", paddingLeft: "20px", paddingRight: "20px" }}>
        <div style={{ maxWidth: "900px", margin: "0 auto" }}>
          {/* Interactive Sample Bar */}
          <div
            style={{
              backgroundColor: "var(--card-bg)",
              border: "1px solid var(--border)",
              borderRadius: "16px",
              padding: "20px 24px",
              marginBottom: "24px",
              boxShadow: "var(--shadow-sm)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "14px" }}>
              <div>
                <h1 style={{ fontSize: "22px", fontWeight: 700, color: "var(--text-primary)", margin: "0 0 4px 0" }}>
                  Interactive Sample Report
                </h1>
                <p style={{ fontSize: "13.5px", color: "var(--text-secondary)", margin: 0 }}>
                  Explore a live MedLens verification report with zero sign-in required.
                </p>
              </div>
              <Link href={scannerHref} className="btn-primary" style={{ padding: "9px 18px", fontSize: "13.5px", textDecoration: "none" }}>
                Scan Your Own Medicine →
              </Link>
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center", justifyContent: "space-between", paddingTop: "12px", borderTop: "1px solid var(--border)" }}>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                <span style={{ fontSize: "12px", fontWeight: 600, color: "var(--text-secondary)" }}>Sample Pack:</span>
                {DEMO_REPORTS.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => setSelectedId(entry.id)}
                    aria-pressed={selectedId === entry.id}
                    style={{
                      padding: "6px 12px",
                      borderRadius: "8px",
                      fontSize: "13px",
                      fontWeight: 600,
                      border: selectedId === entry.id ? "1.5px solid var(--blue)" : "1px solid var(--border)",
                      backgroundColor: selectedId === entry.id ? "var(--blue)" : "var(--surface)",
                      color: selectedId === entry.id ? "#ffffff" : "var(--text-primary)",
                      cursor: "pointer",
                    }}
                  >
                    {entry.label}
                  </button>
                ))}
              </div>

              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }}>
                <label htmlFor="sim-profile-select" style={{ fontSize: "12px", fontWeight: 600, color: "var(--text-secondary)" }}>
                  Simulate Alert:
                </label>
                <select
                  id="sim-profile-select"
                  value={simProfile}
                  onChange={(e) => setSimProfile(e.target.value as SimulatedCondition)}
                  style={{
                    padding: "6px 10px",
                    borderRadius: "8px",
                    border: "1px solid var(--border)",
                    backgroundColor: "var(--input-bg)",
                    color: "var(--text-primary)",
                    fontSize: "12.5px",
                  }}
                >
                  <option value="none">No Allergy / Condition</option>
                  <option value="penicillin">Penicillin Allergy (try Augmentin)</option>
                  <option value="pregnancy">Pregnancy (try Telma 40)</option>
                  <option value="liver">Liver Impairment (try Dolo 650)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Simulated Conflict Banner */}
          {simWarning && (
            <div
              role="alert"
              style={{
                marginBottom: "24px",
                padding: "18px 22px",
                backgroundColor: "var(--red-dim)",
                border: "2px solid var(--red)",
                borderRadius: "14px",
                color: "var(--text-primary)",
              }}
            >
              <div style={{ fontSize: "16px", fontWeight: 700, color: "var(--red)", marginBottom: "4px" }}>
                {simWarning.title}
              </div>
              <p style={{ margin: 0, fontSize: "14px", lineHeight: 1.5 }}>{simWarning.detail}</p>
            </div>
          )}

          {/* Product Overview + 4-Dim Confidence Breakdown */}
          <ProductOverview
            name={report.product.detected_name}
            manufacturer={report.product.manufacturer ?? "Unknown Manufacturer"}
            dosageForm={report.product.dosage_form}
            confidence={report.confidence.identity_confidence}
            confidenceDetails={report.confidence}
            sourceImage={current.image}
          />

          {/* Safety Warnings */}
          <div style={{ marginBottom: "24px" }}>
            <SafetyModule profile={report.safety_profile} />
          </div>

          {/* Spoken Audio Readout */}
          <div style={{ marginBottom: "24px" }}>
            <VoiceReadout report={report} />
          </div>

          {/* Active Ingredients */}
          <h2 style={{ fontSize: "20px", fontWeight: 700, color: "var(--text-primary)", marginBottom: "14px" }}>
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

          <ExcipientCollapse ingredients={excipients} />
        </div>
      </main>

      <Footer />
    </div>
  );
}
