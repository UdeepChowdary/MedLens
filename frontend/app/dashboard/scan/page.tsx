"use client";

import React, { useRef, useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import UploadZone from "@/components/scanner/UploadZone";
import ProcessingPulse from "@/components/scanner/ProcessingPulse";
import { ScrollReveal } from "@/components/ScrollReveal";
import {
  uploadAnalysis,
  createTextAnalysis,
  verifyGeminiKey,
  VerifyKeyResponse,
  getStoredGeminiApiKey,
  setStoredGeminiApiKey,
  clearStoredGeminiApiKey,
} from "@/lib/api";
import { promisifyFileReader } from "@/lib/js-concepts";
import { IcoShield, IcoBrain, IcoCheck, IcoSearch, IcoScan } from "@/components/Icons";

interface DemoSample {
  name: string;
  salt: string;
  category: string;
  badge: string;
  file: string;
}

const DEMO_SAMPLES: DemoSample[] = [
  { name: "Zerodol-SP", salt: "Aceclofenac + Paracetamol + Serratiopeptidase", category: "Pain & Spasm", badge: "Triple Salt", file: "/samples/zerodol_sp.jpg" },
  { name: "Dolo 650", salt: "Paracetamol 650 mg", category: "Pain & Spasm", badge: "Analgesic", file: "/samples/dolo_650.jpg" },
  { name: "Voveran 50", salt: "Diclofenac Sodium 50 mg", category: "Pain & Spasm", badge: "NSAID Risk", file: "/samples/voveran_50.jpg" },
  { name: "Meftal-Spas", salt: "Mefenamic Acid + Dicyclomine", category: "Pain & Spasm", badge: "Antispasmodic", file: "/samples/meftal_spas.jpg" },
  { name: "Telma 40", salt: "Telmisartan 40 mg", category: "Heart & BP", badge: "Boxed Warning", file: "/samples/telma_40.jpg" },
  { name: "Telma-AM", salt: "Telmisartan 40mg + Amlodipine 5mg", category: "Heart & BP", badge: "Dual BP", file: "/samples/telma_am.jpg" },
  { name: "Betaloc 25", salt: "Metoprolol Succinate 25 mg", category: "Heart & BP", badge: "Asthma Risk", file: "/samples/betaloc_25.jpg" },
  { name: "Clopilet 75", salt: "Clopidogrel 75 mg", category: "Heart & BP", badge: "Bleed Risk", file: "/samples/clopilet_75.jpg" },
  { name: "Augmentin 625 Duo", salt: "Amoxicillin + Clavulanate", category: "Antibiotics", badge: "Fixed Ratio", file: "/samples/augmentin_625.jpg" },
  { name: "Ciplox 500", salt: "Ciprofloxacin 500 mg", category: "Antibiotics", badge: "Chelation", file: "/samples/ciplox_500.jpg" },
  { name: "Oflox-OZ", salt: "Ofloxacin 200mg + Ornidazole 500mg", category: "Antibiotics", badge: "Antimicrobial", file: "/samples/oflox_oz.jpg" },
  { name: "Forcan 150", salt: "Fluconazole 150 mg", category: "Antibiotics", badge: "Interaction", file: "/samples/forcan_150.jpg" },
  { name: "Glycomet-GP 1", salt: "Metformin 500mg + Glimepiride 1mg", category: "Diabetes & Thyroid", badge: "Hypoglycemia", file: "/samples/glycomet_gp_1.jpg" },
  { name: "Thyronorm 25", salt: "Thyroxine Sodium 25 mcg", category: "Diabetes & Thyroid", badge: "Empty Stomach", file: "/samples/thyronorm_25.jpg" },
  { name: "Pan 40", salt: "Pantoprazole 40 mg", category: "Cough & Allergy", badge: "PPI Acid", file: "/samples/pan_40.jpg" },
  { name: "Allegra 120", salt: "Fexofenadine HCl 120 mg", category: "Cough & Allergy", badge: "Antihistamine", file: "/samples/allegra_120.jpg" },
  { name: "Sinarest-AF", salt: "Phenylephrine + CPM + Citrate", category: "Cough & Allergy", badge: "Triple OTC", file: "/samples/sinarest_af.jpg" },
  { name: "Ascoril-D Plus", salt: "Dextromethorphan + Phenylephrine + CPM", category: "Cough & Allergy", badge: "Dry Cough", file: "/samples/ascoril_d_plus.jpg" },
];

const QUICK_MEDS = [
  { name: "Zerodol-SP", badge: "Triple Salt" },
  { name: "Telma 40", badge: "BP" },
  { name: "Augmentin 625 Duo", badge: "Antibiotic" },
  { name: "Dolo 650", badge: "Fever" },
  { name: "Pan 40", badge: "Acidity" },
  { name: "Glycomet 500", badge: "Diabetes" },
];

export default function ScanPage() {
  const router = useRouter();
  const [isProcessing, setIsProcessing] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [currentStageIndex, setCurrentStageIndex] = useState(0);
  const [progressPercent, setProgressPercent] = useState(15);
  const [stageMessage, setStageMessage] = useState("Analyzing image clarity & diagnostics...");
  const [isCompleted, setIsCompleted] = useState(false);

  // Progressive disclosure drawers
  const [showSamplesDrawer, setShowSamplesDrawer] = useState(false);
  const [sampleCategory, setSampleCategory] = useState<string>("All");
  const [showByokPanel, setShowByokPanel] = useState(false);
  const [showHowToGuide, setShowHowToGuide] = useState(false);

  // BYOK Gemini API Key & Personalization Settings
  const [geminiApiKey, setGeminiApiKey] = useState("");
  const [savedKey, setSavedKey] = useState("");
  const [showApiKeyText, setShowApiKeyText] = useState(false);
  const [isTestingKey, setIsTestingKey] = useState(false);
  const [keyValidation, setKeyValidation] = useState<VerifyKeyResponse | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // Mode Switcher
  const [scanMode, setScanMode] = useState<"photo" | "text">("photo");
  const [textQuery, setTextQuery] = useState("");
  const [isSubmittingText, setIsSubmittingText] = useState(false);

  // User Health Profile Context (empty by default — never fabricate medical history)
  const [userAllergies, setUserAllergies] = useState<string[]>([]);
  const [userConditions, setUserConditions] = useState<string[]>([]);

  const timerRef = useRef<NodeJS.Timeout[]>([]);
  const scanSessionRef = useRef(0);
  const previewUrlRef = useRef<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const storedKey = getStoredGeminiApiKey();
        if (storedKey) {
          setGeminiApiKey(storedKey);
          setSavedKey(storedKey);
        }

        const storedAllergies = localStorage.getItem("medlens_user_allergies");
        if (storedAllergies) {
          const parsed = JSON.parse(storedAllergies);
          if (Array.isArray(parsed)) setUserAllergies(parsed);
        }

        const storedConditions = localStorage.getItem("medlens_user_conditions");
        if (storedConditions) {
          const parsed = JSON.parse(storedConditions);
          if (Array.isArray(parsed)) setUserConditions(parsed);
        }
      } catch {
        // Local storage fallback
      }
    }, 0);

    return () => {
      clearTimeout(timer);
      timerRef.current.forEach(clearTimeout);
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  const clearAllTimers = () => {
    timerRef.current.forEach(clearTimeout);
    timerRef.current = [];
  };

  const resetPreviewUrl = (nextUrl: string | null) => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
    }
    previewUrlRef.current = nextUrl;
    setPreviewUrl(nextUrl);
  };

  const handleTestKey = async () => {
    if (!geminiApiKey.trim()) {
      setKeyValidation({ valid: false, message: "Please paste or enter your Gemini API key first." });
      return;
    }
    setIsTestingKey(true);
    setKeyValidation(null);
    try {
      const { data, error } = await verifyGeminiKey(geminiApiKey.trim());
      if (error) {
        setKeyValidation({ valid: false, message: error.message });
      } else if (data) {
        setKeyValidation(data);
      }
    } catch {
      setKeyValidation({ valid: false, message: "Connection to verification service failed." });
    } finally {
      setIsTestingKey(false);
    }
  };

  const handleSaveKey = () => {
    const trimmed = geminiApiKey.trim();
    try {
      setStoredGeminiApiKey(trimmed);
      setSavedKey(trimmed);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3500);
    } catch {
      // Storage error handling
    }
  };

  const handleClearKey = () => {
    try {
      clearStoredGeminiApiKey();
      setGeminiApiKey("");
      setSavedKey("");
      setKeyValidation(null);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3500);
    } catch {
      // Storage error handling
    }
  };

  const handleFileSelected = async (file: File) => {
    clearAllTimers();
    const activeSession = ++scanSessionRef.current;

    setUploadError(null);
    setIsCompleted(false);
    setCurrentStageIndex(0);
    setProgressPercent(18);
    setStageMessage("Checking image clarity & diagnostics...");
    resetPreviewUrl(URL.createObjectURL(file));
    setIsProcessing(true);

    // Keep encoded preview in memory and persist only keyed by the resulting analysis_id
    const dataUrlPromise = promisifyFileReader(file).catch(() => null);

    const t1 = setTimeout(() => {
      if (scanSessionRef.current !== activeSession) return;
      setCurrentStageIndex(1);
      setProgressPercent(40);
      setStageMessage("Extracting packaging text & active salt labels...");
    }, 450);

    const t2 = setTimeout(() => {
      if (scanSessionRef.current !== activeSession) return;
      setCurrentStageIndex(2);
      setProgressPercent(65);
      setStageMessage("Normalizing active salts against canonical INN registry...");
    }, 950);

    const t3 = setTimeout(() => {
      if (scanSessionRef.current !== activeSession) return;
      setCurrentStageIndex(3);
      setProgressPercent(82);
      setStageMessage(
        savedKey
          ? "Cross-referencing openFDA & preparing personalized safety check..."
          : "Querying openFDA, PubChem & Indian Pharmacopoeia monographs..."
      );
    }, 1450);

    const t4 = setTimeout(() => {
      if (scanSessionRef.current !== activeSession) return;
      setStageMessage("Server is analyzing (waking up cloud worker if idle — up to ~30s on first scan)...");
    }, 6500);

    timerRef.current.push(t1, t2, t3, t4);

    try {
      const { data, error } = await uploadAnalysis(file);
      if (scanSessionRef.current !== activeSession) return;
      clearAllTimers();

      if (error) {
        setUploadError(error.message);
        return;
      }

      if (data) {
        const dataUrl = await dataUrlPromise;
        if (dataUrl) {
          try {
            sessionStorage.setItem(`scanned_image_${data.analysis_id}`, dataUrl);
          } catch {
            // Quota fallback
          }
        }
        sessionStorage.setItem("analysis_id", data.analysis_id);

        setCurrentStageIndex(4);
        setProgressPercent(100);
        setIsCompleted(true);
        setStageMessage("Verification complete. Opening report...");

        setTimeout(() => {
          if (scanSessionRef.current !== activeSession) return;
          router.push(`/dashboard/results/${data.analysis_id}`);
        }, 650);
      }
    } catch (err: unknown) {
      if (scanSessionRef.current !== activeSession) return;
      clearAllTimers();
      const message = err instanceof Error ? err.message : "Unexpected analysis error";
      setUploadError(message);
    }
  };

  const handleTextSubmit = async (queryToSubmit?: string) => {
    const query = (queryToSubmit ?? textQuery).trim();
    if (!query) return;

    clearAllTimers();
    const activeSession = ++scanSessionRef.current;

    setUploadError(null);
    setIsCompleted(false);
    setCurrentStageIndex(0);
    setProgressPercent(25);
    setStageMessage(`Searching medicine monographs for "${query}"...`);
    resetPreviewUrl(null);
    setIsProcessing(true);
    setIsSubmittingText(true);

    const t1 = setTimeout(() => {
      if (scanSessionRef.current !== activeSession) return;
      setCurrentStageIndex(1);
      setProgressPercent(52);
      setStageMessage("Resolving brand to canonical INN active salts...");
    }, 450);

    const t2 = setTimeout(() => {
      if (scanSessionRef.current !== activeSession) return;
      setCurrentStageIndex(2);
      setProgressPercent(78);
      setStageMessage("Evaluating contraindications & pharmacology references...");
    }, 900);

    timerRef.current.push(t1, t2);

    try {
      const { data, error } = await createTextAnalysis(query);
      if (scanSessionRef.current !== activeSession) return;
      clearAllTimers();
      setIsSubmittingText(false);

      if (error) {
        setUploadError(error.message);
        return;
      }

      if (data) {
        sessionStorage.setItem("analysis_id", data.analysis_id);
        setCurrentStageIndex(4);
        setProgressPercent(100);
        setIsCompleted(true);
        setStageMessage("Safety report ready. Opening...");

        setTimeout(() => {
          if (scanSessionRef.current !== activeSession) return;
          router.push(`/dashboard/results/${data.analysis_id}`);
        }, 600);
      }
    } catch (err: unknown) {
      if (scanSessionRef.current !== activeSession) return;
      clearAllTimers();
      setIsSubmittingText(false);
      const message = err instanceof Error ? err.message : "Text analysis request failed";
      setUploadError(message);
    }
  };

  const handleCancelOrRetry = () => {
    scanSessionRef.current += 1;
    clearAllTimers();
    setIsProcessing(false);
    setIsSubmittingText(false);
    setUploadError(null);
    setIsCompleted(false);
    resetPreviewUrl(null);
  };

  const handleSelectDemoSample = async (samplePath: string, fileName: string) => {
    try {
      setUploadError(null);
      const response = await fetch(samplePath);
      if (!response.ok) {
        throw new Error(`Sample image could not be loaded (HTTP ${response.status}).`);
      }
      const blob = await response.blob();
      const mimeType = blob.type && blob.type.startsWith("image/") ? blob.type : "image/jpeg";
      const file = new File([blob], fileName, { type: mimeType });
      void handleFileSelected(file);
    } catch (err: unknown) {
      clearAllTimers();
      setIsProcessing(true);
      setIsCompleted(false);
      setUploadError(err instanceof Error ? err.message : "Failed to load the selected sample packaging image.");
    }
  };

  return (
    <div style={{ minHeight: "100%", backgroundColor: "var(--surface)", display: "flex", flexDirection: "column" }}>
      <div style={{ flex: 1, padding: "36px 24px 80px", display: "flex", flexDirection: "column", alignItems: "center" }}>
        <ScrollReveal variant="fade-up" style={{ width: "100%", maxWidth: "760px", margin: "0 auto" }}>
          {/* Header */}
          <div style={{ textAlign: "center", marginBottom: "28px" }}>
            <h1 style={{ fontSize: "30px", fontWeight: 700, color: "var(--text-primary)", letterSpacing: "-0.025em", marginBottom: "8px" }}>
              Scan Medicine Packaging
            </h1>
            <p style={{ fontSize: "15px", color: "var(--text-secondary)", maxWidth: "560px", margin: "0 auto", lineHeight: "1.6" }}>
              Upload a photo of a blister pack or bottle label, or search by name if the strip is cut or damaged.
            </p>
          </div>

          <div style={{ width: "100%", maxWidth: "720px", margin: "0 auto" }}>
            {!isProcessing ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
                {/* Mode Selector Tabs */}
                <div
                  role="tablist"
                  aria-label="Input method"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                    backgroundColor: "var(--surface-alt)",
                    padding: "6px",
                    borderRadius: "14px",
                    maxWidth: "480px",
                    width: "100%",
                    margin: "0 auto",
                    border: "1px solid var(--border)",
                  }}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={scanMode === "photo"}
                    onClick={() => setScanMode("photo")}
                    style={{
                      flex: 1,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: "8px",
                      padding: "10px 14px",
                      borderRadius: "10px",
                      fontSize: "13.5px",
                      fontWeight: 600,
                      border: "none",
                      cursor: "pointer",
                      backgroundColor: scanMode === "photo" ? "var(--card-bg)" : "transparent",
                      color: scanMode === "photo" ? "var(--text-primary)" : "var(--text-secondary)",
                      boxShadow: scanMode === "photo" ? "var(--shadow-sm)" : "none",
                    }}
                  >
                    <IcoScan size={17} color={scanMode === "photo" ? "var(--blue)" : "var(--text-secondary)"} />
                    <span>Scan Blister Pack</span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={scanMode === "text"}
                    onClick={() => setScanMode("text")}
                    style={{
                      flex: 1,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: "8px",
                      padding: "10px 14px",
                      borderRadius: "10px",
                      fontSize: "13.5px",
                      fontWeight: 600,
                      border: "none",
                      cursor: "pointer",
                      backgroundColor: scanMode === "text" ? "var(--card-bg)" : "transparent",
                      color: scanMode === "text" ? "var(--text-primary)" : "var(--text-secondary)",
                      boxShadow: scanMode === "text" ? "var(--shadow-sm)" : "none",
                    }}
                  >
                    <IcoSearch size={17} color={scanMode === "text" ? "var(--blue)" : "var(--text-secondary)"} />
                    <span>Search by Name</span>
                  </button>
                </div>

                {/* Primary Input Surface */}
                {scanMode === "photo" ? (
                  <UploadZone onFileSelected={(f) => void handleFileSelected(f)} />
                ) : (
                  <div
                    style={{
                      backgroundColor: "var(--card-bg)",
                      border: "1px solid var(--border)",
                      borderRadius: "16px",
                      padding: "24px",
                      boxShadow: "var(--shadow-sm)",
                    }}
                  >
                    <h2 style={{ fontSize: "17px", fontWeight: 700, color: "var(--text-primary)", marginBottom: "6px" }}>
                      Search Medicine by Brand or Salt
                    </h2>
                    <p style={{ fontSize: "13.5px", color: "var(--text-secondary)", marginBottom: "16px", lineHeight: "1.5" }}>
                      Helpful when a tablet strip is cut, creased, or missing its outer label.
                    </p>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleTextSubmit();
                      }}
                      style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", marginBottom: "16px" }}
                    >
                      <div style={{ position: "relative", flex: "1 1 260px" }}>
                        <div
                          aria-hidden="true"
                          style={{
                            position: "absolute",
                            left: "14px",
                            top: "50%",
                            transform: "translateY(-50%)",
                            pointerEvents: "none",
                            display: "flex",
                          }}
                        >
                          <IcoSearch size={18} color="var(--text-muted)" />
                        </div>
                        <label htmlFor="manual-med-search" className="sr-only">
                          Medicine brand or chemical salt name
                        </label>
                        <input
                          id="manual-med-search"
                          type="text"
                          value={textQuery}
                          onChange={(e) => setTextQuery(e.target.value)}
                          placeholder="e.g. Zerodol-SP, Telma 40, Augmentin 625, Dolo 650"
                          style={{
                            width: "100%",
                            padding: "13px 40px 13px 42px",
                            fontSize: "14px",
                            borderRadius: "10px",
                            border: "1px solid var(--border)",
                            backgroundColor: "var(--input-bg)",
                            color: "var(--text-primary)",
                          }}
                        />
                        {textQuery && (
                          <button
                            type="button"
                            onClick={() => setTextQuery("")}
                            aria-label="Clear search query"
                            style={{
                              position: "absolute",
                              right: "12px",
                              top: "50%",
                              transform: "translateY(-50%)",
                              background: "none",
                              border: "none",
                              color: "var(--text-muted)",
                              cursor: "pointer",
                              fontSize: "14px",
                              fontWeight: 700,
                              padding: "4px",
                            }}
                          >
                            ✕
                          </button>
                        )}
                      </div>
                      <button
                        type="submit"
                        disabled={!textQuery.trim() || isSubmittingText}
                        className="btn-primary"
                        style={{
                          padding: "13px 20px",
                          fontSize: "14px",
                          opacity: !textQuery.trim() ? 0.55 : 1,
                          cursor: !textQuery.trim() ? "not-allowed" : "pointer",
                        }}
                      >
                        Generate Report →
                      </button>
                    </form>

                    <div>
                      <div style={{ fontSize: "12px", fontWeight: 600, color: "var(--text-secondary)", marginBottom: "8px" }}>
                        Common lookups:
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                        {QUICK_MEDS.map((med) => (
                          <button
                            key={med.name}
                            type="button"
                            onClick={() => {
                              setTextQuery(med.name);
                              void handleTextSubmit(med.name);
                            }}
                            style={{
                              fontSize: "12px",
                              fontWeight: 600,
                              padding: "6px 12px",
                              borderRadius: "20px",
                              border: "1px solid var(--border)",
                              backgroundColor: "var(--surface)",
                              color: "var(--text-primary)",
                              cursor: "pointer",
                            }}
                          >
                            {med.name} <span style={{ color: "var(--text-muted)", fontWeight: 500 }}>({med.badge})</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* Collapsible Sample Blister Drawer */}
                <div
                  style={{
                    backgroundColor: "var(--card-bg)",
                    border: "1px solid var(--border)",
                    borderRadius: "14px",
                    overflow: "hidden",
                    boxShadow: "var(--shadow-sm)",
                  }}
                >
                  <button
                    type="button"
                    aria-expanded={showSamplesDrawer}
                    onClick={() => setShowSamplesDrawer((prev) => !prev)}
                    style={{
                      width: "100%",
                      padding: "16px 20px",
                      background: "none",
                      border: "none",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "12px",
                      cursor: "pointer",
                      textAlign: "left",
                    }}
                  >
                    <div>
                      <div style={{ fontSize: "14px", fontWeight: 700, color: "var(--text-primary)" }}>
                        Don&apos;t have packaging nearby? Try a sample blister pack
                      </div>
                      <div style={{ fontSize: "12.5px", color: "var(--text-secondary)" }}>
                        18 verified baseline medicines across Pain, BP, Antibiotics, Diabetes &amp; Allergy
                      </div>
                    </div>
                    <span
                      style={{
                        fontSize: "12.5px",
                        fontWeight: 600,
                        color: "var(--blue)",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {showSamplesDrawer ? "Hide samples ▲" : "Browse 18 samples ▼"}
                    </span>
                  </button>

                  {showSamplesDrawer && (
                    <div style={{ padding: "0 20px 20px", borderTop: "1px solid var(--border)", paddingTop: "16px" }}>
                      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginBottom: "14px" }}>
                        {["All", "Pain & Spasm", "Heart & BP", "Antibiotics", "Diabetes & Thyroid", "Cough & Allergy"].map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setSampleCategory(cat)}
                            style={{
                              fontSize: "11.5px",
                              fontWeight: 600,
                              padding: "4px 10px",
                              borderRadius: "14px",
                              border: sampleCategory === cat ? "1px solid var(--blue)" : "1px solid var(--border)",
                              backgroundColor: sampleCategory === cat ? "var(--blue)" : "var(--surface)",
                              color: sampleCategory === cat ? "#ffffff" : "var(--text-secondary)",
                              cursor: "pointer",
                            }}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>

                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
                          gap: "10px",
                          maxHeight: "320px",
                          overflowY: "auto",
                        }}
                      >
                        {DEMO_SAMPLES.filter((s) => sampleCategory === "All" || s.category === sampleCategory).map((sample) => (
                          <button
                            key={sample.name}
                            type="button"
                            onClick={() =>
                              void handleSelectDemoSample(
                                sample.file,
                                `${sample.name.toLowerCase().replace(/[^a-z0-9]/g, "_")}.jpg`
                              )
                            }
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "10px",
                              padding: "9px 11px",
                              borderRadius: "10px",
                              border: "1px solid var(--border)",
                              backgroundColor: "var(--surface)",
                              cursor: "pointer",
                              textAlign: "left",
                            }}
                          >
                            <div
                              style={{
                                width: "38px",
                                height: "38px",
                                borderRadius: "8px",
                                overflow: "hidden",
                                flexShrink: 0,
                                border: "1px solid var(--border)",
                              }}
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={sample.file} alt={sample.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                            </div>
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "4px" }}>
                                <span style={{ fontSize: "12.5px", fontWeight: 700, color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                  {sample.name}
                                </span>
                                <span style={{ fontSize: "10px", fontWeight: 600, padding: "1px 6px", borderRadius: "6px", backgroundColor: "var(--surface-alt)", color: "var(--text-secondary)", whiteSpace: "nowrap" }}>
                                  {sample.badge}
                                </span>
                              </div>
                              <div style={{ fontSize: "11px", color: "var(--text-secondary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {sample.salt}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Compact Health Profile & AI Key Status Strip */}
                <div
                  style={{
                    backgroundColor: "var(--card-bg)",
                    border: "1px solid var(--border)",
                    borderRadius: "14px",
                    padding: "16px 20px",
                    boxShadow: "var(--shadow-sm)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "12px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", fontSize: "13px", color: "var(--text-secondary)" }}>
                      <IcoShield size={18} color="var(--blue)" />
                      <span>
                        Profile:{" "}
                        <strong style={{ color: "var(--text-primary)" }}>
                          {userAllergies.length} {userAllergies.length === 1 ? "allergy" : "allergies"}
                        </strong>
                        {" · "}
                        <strong style={{ color: "var(--text-primary)" }}>
                          {userConditions.length} {userConditions.length === 1 ? "condition" : "conditions"}
                        </strong>
                      </span>
                      <Link href="/dashboard/profile" style={{ color: "var(--blue)", fontWeight: 600, textDecoration: "none" }}>
                        {userAllergies.length === 0 && userConditions.length === 0 ? "Add health profile →" : "Edit profile →"}
                      </Link>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                      <span
                        style={{
                          padding: "4px 10px",
                          borderRadius: "9999px",
                          fontSize: "12px",
                          fontWeight: 600,
                          backgroundColor: savedKey ? "var(--surface-green)" : "var(--surface-alt)",
                          color: savedKey ? "var(--green)" : "var(--text-secondary)",
                          border: `1px solid ${savedKey ? "var(--border-green)" : "var(--border)"}`,
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "5px",
                        }}
                      >
                        <IcoBrain size={14} color={savedKey ? "var(--green)" : "var(--text-secondary)"} />
                        {savedKey ? "Gemini AI Active" : "Standard Monograph Mode"}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowByokPanel((prev) => !prev)}
                        style={{
                          background: "none",
                          border: "1px solid var(--border)",
                          borderRadius: "8px",
                          padding: "5px 10px",
                          fontSize: "12px",
                          fontWeight: 600,
                          color: "var(--text-primary)",
                          cursor: "pointer",
                        }}
                      >
                        {showByokPanel ? "Close AI Key" : savedKey ? "Manage Key" : "Add AI Key (Optional)"}
                      </button>
                    </div>
                  </div>

                  {showByokPanel && (
                    <div style={{ marginTop: "16px", paddingTop: "16px", borderTop: "1px solid var(--border)" }}>
                      <label htmlFor="scan-gemini-key" style={{ display: "block", fontSize: "13px", fontWeight: 600, color: "var(--text-primary)", marginBottom: "6px" }}>
                        Google Gemini API Key (Optional — stored only in your browser)
                      </label>
                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                        <div style={{ position: "relative", flex: "1 1 240px" }}>
                          <input
                            id="scan-gemini-key"
                            type={showApiKeyText ? "text" : "password"}
                            placeholder="Paste your Gemini API key..."
                            value={geminiApiKey}
                            onChange={(e) => {
                              setGeminiApiKey(e.target.value);
                              setKeyValidation(null);
                            }}
                            style={{
                              width: "100%",
                              padding: "10px 50px 10px 12px",
                              borderRadius: "8px",
                              border: "1px solid var(--border)",
                              fontSize: "13px",
                              fontFamily: "var(--font-mono)",
                              backgroundColor: "var(--input-bg)",
                              color: "var(--text-primary)",
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => setShowApiKeyText(!showApiKeyText)}
                            style={{
                              position: "absolute",
                              right: "10px",
                              top: "50%",
                              transform: "translateY(-50%)",
                              background: "none",
                              border: "none",
                              cursor: "pointer",
                              color: "var(--text-secondary)",
                              fontSize: "12px",
                              fontWeight: 600,
                            }}
                          >
                            {showApiKeyText ? "Hide" : "Show"}
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => void handleTestKey()}
                          disabled={isTestingKey || !geminiApiKey.trim()}
                          style={{
                            backgroundColor: "var(--surface)",
                            color: "var(--text-primary)",
                            border: "1px solid var(--border)",
                            padding: "10px 14px",
                            borderRadius: "8px",
                            fontSize: "13px",
                            fontWeight: 600,
                            cursor: isTestingKey || !geminiApiKey.trim() ? "not-allowed" : "pointer",
                            opacity: !geminiApiKey.trim() ? 0.6 : 1,
                          }}
                        >
                          {isTestingKey ? "Testing..." : "Test"}
                        </button>

                        <button
                          type="button"
                          onClick={handleSaveKey}
                          style={{
                            backgroundColor: "var(--blue)",
                            color: "#ffffff",
                            border: "none",
                            padding: "10px 16px",
                            borderRadius: "8px",
                            fontSize: "13px",
                            fontWeight: 600,
                            cursor: "pointer",
                          }}
                        >
                          Save Key
                        </button>

                        {savedKey && (
                          <button
                            type="button"
                            onClick={handleClearKey}
                            style={{
                              backgroundColor: "transparent",
                              color: "var(--red)",
                              border: "1px solid var(--border-red)",
                              padding: "10px 12px",
                              borderRadius: "8px",
                              fontSize: "13px",
                              fontWeight: 600,
                              cursor: "pointer",
                            }}
                          >
                            Clear
                          </button>
                        )}
                      </div>

                      {keyValidation && (
                        <div
                          role="status"
                          style={{
                            marginTop: "10px",
                            padding: "8px 12px",
                            borderRadius: "8px",
                            fontSize: "12px",
                            backgroundColor: keyValidation.valid ? "var(--surface-green)" : "var(--red-dim)",
                            color: keyValidation.valid ? "var(--green)" : "var(--red)",
                            border: `1px solid ${keyValidation.valid ? "var(--border-green)" : "var(--border-red)"}`,
                          }}
                        >
                          {keyValidation.message}
                        </div>
                      )}

                      {saveSuccess && (
                        <div
                          role="status"
                          style={{
                            marginTop: "10px",
                            padding: "8px 12px",
                            borderRadius: "8px",
                            fontSize: "12px",
                            backgroundColor: "var(--blue-dim)",
                            color: "var(--blue)",
                            border: "1px solid var(--blue-border)",
                            display: "flex",
                            alignItems: "center",
                            gap: "6px",
                          }}
                        >
                          <IcoCheck size={14} color="var(--blue)" />
                          <span>{savedKey ? "Gemini API key saved in your browser." : "Key removed. Using Standard Monograph mode."}</span>
                        </div>
                      )}

                      <div style={{ marginTop: "10px", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "8px", fontSize: "12px" }}>
                        <button
                          type="button"
                          onClick={() => setShowHowToGuide((prev) => !prev)}
                          style={{ background: "none", border: "none", padding: 0, color: "var(--blue)", cursor: "pointer", fontWeight: 600 }}
                        >
                          {showHowToGuide ? "Hide 3-step setup guide" : "How to get a free Gemini API key?"}
                        </button>
                        <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer" style={{ color: "var(--blue)", textDecoration: "none", fontWeight: 600 }}>
                          Open Google AI Studio ↗
                        </a>
                      </div>

                      {showHowToGuide && (
                        <ol style={{ marginTop: "10px", paddingLeft: "18px", fontSize: "12.5px", color: "var(--text-secondary)", lineHeight: 1.6 }}>
                          <li>Sign in at Google AI Studio (aistudio.google.com/app/apikey).</li>
                          <li>Click <strong>Create API key</strong> (free personal tier).</li>
                          <li>Paste the key above and click <strong>Save Key</strong>.</li>
                        </ol>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              /* Processing Pipeline */
              <div className="flex flex-col items-center">
                {previewUrl && (
                  <div className="mb-6 w-40 h-40 relative rounded-xl overflow-hidden border-2 border-[var(--border)] shadow-md">
                    <Image src={previewUrl} alt="Uploaded scan preview" fill className="object-cover" unoptimized />
                  </div>
                )}
                <ProcessingPulse
                  currentStageIndex={currentStageIndex}
                  progressPercent={progressPercent}
                  stageMessage={stageMessage}
                  isCompleted={isCompleted}
                  error={uploadError}
                  onRetry={handleCancelOrRetry}
                  onCancel={handleCancelOrRetry}
                />
              </div>
            )}
          </div>
        </ScrollReveal>
      </div>
    </div>
  );
}
