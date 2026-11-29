"use client";

import React, { useState, useEffect, useRef } from "react";
import { useAccessibility, FontSizeOption, ContrastOption } from "@/context/AccessibilityContext";

const IcoAccessibility = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="4.5" r="1.5" fill="currentColor" stroke="none" />
    <path d="M5 8.5h14" />
    <path d="M12 8.5v5.5" />
    <path d="M9.5 20.5l2.5-6.5 2.5 6.5" />
  </svg>
);

export default function AccessibilityToolbar() {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const wasOpenRef = useRef(false);

  const {
    fontSize,
    contrastMode,
    dyslexicFont,
    reducedMotion,
    speechLang,
    speechRate,
    setFontSize,
    setContrastMode,
    setDyslexicFont,
    setReducedMotion,
    setSpeechLang,
    setSpeechRate,
    speak,
    stopSpeaking,
    isSpeaking,
    hasNativeVoice,
    getBestVoiceForLang,
    activeVoiceName,
    ttsNotice,
    resetDefaults,
  } = useAccessibility();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === "a" || e.key === "A")) {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      }
      if (e.key === "Escape" && isOpen) {
        setIsOpen(false);
      }
      if (e.key === "Tab" && isOpen && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length > 0) {
          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  // Move focus into dialog on open and restore to trigger on close
  useEffect(() => {
    if (isOpen) {
      wasOpenRef.current = true;
      closeBtnRef.current?.focus();
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      triggerRef.current?.focus();
    }
  }, [isOpen]);

  const testVoiceSample = () => {
    const isNative = hasNativeVoice(speechLang);
    let sampleText = "";

    if (speechLang.startsWith("hi")) {
      sampleText = isNative
        ? "मेडलेंस सक्रिय दवा सत्यापित: पैरासिटामोल ६५० मिलीग्राम। बुखार और दर्द में राहत के लिए सुरक्षित।"
        : "MedLens verified medicine: Paracetamol 650 milligram. Yeh dawai bukhar aur dard mein aaram ke liye surakshit hai.";
    } else if (speechLang.startsWith("te")) {
      sampleText = isNative
        ? "మెడ్‌లెన్స్ ఔషధ ధృవీకరణ: పారాసిటమాల్ 650 మిల్లీగ్రాములు. జ్వరం మరియు నొప్పి నివారణకు సిఫార్సు చేయబడింది."
        : "MedLens verified medicine: Paracetamol 650 milligram. Ee mandhu jvaram mariyu noppi thagginchataniki upayogapaduthundhi.";
    } else if (speechLang.startsWith("ta")) {
      sampleText = isNative
        ? "மெட்லென்ஸ் மருந்து சரிபார்ப்பு: பாராசிட்டமால் 650 மில்லிகிராம். காய்ச்சல் மற்றும் வலி நிவாரணத்திற்கு பாதுகாப்பானது."
        : "MedLens verified medicine: Paracetamol 650 milligram. Indha marundhu kaichal matrum valiyai kuraikka payanpadugiradhu.";
    } else if (speechLang.startsWith("es")) {
      sampleText = "MedLens medicamento verificado: Paracetamol 650 miligramos. Seguro para la fiebre y el alivio del dolor.";
    } else {
      sampleText = "MedLens active salt verified: Paracetamol 650 milligrams. Safe for fever and pain relief.";
    }

    speak(sampleText, undefined, speechLang);
  };

  const isNative = hasNativeVoice(speechLang);
  const detectedVoiceName = activeVoiceName || getBestVoiceForLang(speechLang)?.name;

  return (
    <>
      {/* Floating Accessibility Trigger Button (Bottom-Right) */}
      <div className="print-hide" style={{ position: "fixed", bottom: "20px", right: "20px", zIndex: 9980 }}>
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          aria-expanded={isOpen}
          aria-haspopup="dialog"
          aria-label="Open Accessibility and Voice Settings (Shortcut: Alt + A)"
          title="Accessibility & Voice Settings (Alt + A)"
          style={{
            width: "48px",
            height: "48px",
            borderRadius: "50%",
            backgroundColor: "var(--blue)",
            color: "#ffffff",
            border: "2px solid var(--card-bg)",
            boxShadow: "0 4px 14px rgba(15, 23, 42, 0.25)",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            transition: "transform 0.15s ease, background-color 0.15s ease",
          }}
        >
          <IcoAccessibility />
        </button>
      </div>

      {/* Click-outside backdrop + Dialog */}
      {isOpen && (
        <>
          <div
            aria-hidden="true"
            onClick={() => setIsOpen(false)}
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 9982,
              backgroundColor: "rgba(15, 23, 42, 0.25)",
            }}
          />

          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="a11y-title"
            style={{
              position: "fixed",
              bottom: "78px",
              right: "20px",
              zIndex: 9985,
              width: "360px",
              maxWidth: "calc(100vw - 40px)",
              backgroundColor: "var(--card-bg)",
              border: "1px solid var(--border)",
              borderRadius: "16px",
              boxShadow: "0 20px 40px rgba(15, 23, 42, 0.25)",
              overflow: "hidden",
              display: "flex",
              flexDirection: "column",
              maxHeight: "80vh",
            }}
          >
            {/* Header */}
            <div
              style={{
                padding: "16px 20px",
                backgroundColor: "var(--surface)",
                borderBottom: "1px solid var(--border)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px", color: "var(--blue)" }}>
                <IcoAccessibility />
                <h2 id="a11y-title" style={{ fontSize: "15px", fontWeight: 700, color: "var(--text-primary)", margin: 0 }}>
                  Accessibility &amp; Voice
                </h2>
              </div>
              <button
                ref={closeBtnRef}
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close accessibility settings"
                style={{
                  background: "none",
                  border: "1px solid transparent",
                  borderRadius: "6px",
                  color: "var(--text-secondary)",
                  cursor: "pointer",
                  minWidth: "44px",
                  minHeight: "44px",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "16px",
                  lineHeight: 1,
                }}
              >
                ✕
              </button>
            </div>

            {/* Body Settings */}
            <div style={{ padding: "18px 20px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "18px" }}>
              {/* 1. Text Size Scaling */}
              <div>
                <div style={{ fontSize: "12.5px", fontWeight: 700, color: "var(--text-primary)", marginBottom: "8px" }}>
                  Text Size
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "6px" }}>
                  {(
                    [
                      { id: "normal", label: "Standard", hint: "100%" },
                      { id: "large", label: "Large", hint: "115%" },
                      { id: "xlarge", label: "X-Large", hint: "130%" },
                    ] as { id: FontSizeOption; label: string; hint: string }[]
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setFontSize(item.id)}
                      aria-pressed={fontSize === item.id}
                      style={{
                        padding: "8px 6px",
                        borderRadius: "8px",
                        border: fontSize === item.id ? "2px solid var(--blue)" : "1px solid var(--border)",
                        backgroundColor: fontSize === item.id ? "var(--blue-dim)" : "var(--surface)",
                        color: fontSize === item.id ? "var(--blue)" : "var(--text-secondary)",
                        fontWeight: 600,
                        fontSize: "12px",
                        cursor: "pointer",
                        textAlign: "center",
                      }}
                    >
                      <div>{item.label}</div>
                      <div style={{ fontSize: "10px", opacity: 0.8 }}>{item.hint}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* 2. High Contrast Theme */}
              <div>
                <div style={{ fontSize: "12.5px", fontWeight: 700, color: "var(--text-primary)", marginBottom: "8px" }}>
                  Visual Contrast &amp; Theme
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "6px" }}>
                  {(
                    [
                      { id: "standard", label: "Standard" },
                      { id: "high-contrast", label: "High Light" },
                      { id: "dark-contrast", label: "High Dark" },
                    ] as { id: ContrastOption; label: string }[]
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setContrastMode(item.id)}
                      aria-pressed={contrastMode === item.id}
                      style={{
                        padding: "8px 6px",
                        borderRadius: "8px",
                        border: contrastMode === item.id ? "2px solid var(--blue)" : "1px solid var(--border)",
                        backgroundColor: contrastMode === item.id ? "var(--blue-dim)" : "var(--surface)",
                        color: contrastMode === item.id ? "var(--blue)" : "var(--text-secondary)",
                        fontWeight: 600,
                        fontSize: "11.5px",
                        cursor: "pointer",
                      }}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 3. Toggles: Dyslexia Font & Reduced Motion */}
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", fontSize: "13px", color: "var(--text-primary)" }}>
                  <span style={{ fontWeight: 600 }}>Dyslexia-Friendly Spacing</span>
                  <input
                    type="checkbox"
                    checked={dyslexicFont}
                    onChange={(e) => setDyslexicFont(e.target.checked)}
                    style={{ width: "18px", height: "18px", cursor: "pointer" }}
                  />
                </label>

                <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", fontSize: "13px", color: "var(--text-primary)" }}>
                  <span style={{ fontWeight: 600 }}>Reduce Animations</span>
                  <input
                    type="checkbox"
                    checked={reducedMotion}
                    onChange={(e) => setReducedMotion(e.target.checked)}
                    style={{ width: "18px", height: "18px", cursor: "pointer" }}
                  />
                </label>
              </div>

              {/* 4. Vernacular Audio & Speech Settings */}
              <div style={{ borderTop: "1px solid var(--border)", paddingTop: "14px" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "8px" }}>
                  <label htmlFor="a11y-voice-lang" style={{ fontSize: "12.5px", fontWeight: 700, color: "var(--text-primary)" }}>
                    Spoken Readout Language
                  </label>
                  {isSpeaking && (
                    <span style={{ fontSize: "11px", color: "var(--green)", fontWeight: 700 }}>
                      Speaking...
                    </span>
                  )}
                </div>

                <select
                  id="a11y-voice-lang"
                  value={speechLang}
                  onChange={(e) => setSpeechLang(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    borderRadius: "8px",
                    border: "1px solid var(--border)",
                    fontSize: "13px",
                    backgroundColor: "var(--input-bg)",
                    color: "var(--text-primary)",
                    cursor: "pointer",
                  }}
                >
                  <option value="en-US">English (US / UK)</option>
                  <option value="hi-IN">Hindi (हिंदी)</option>
                  <option value="te-IN">Telugu (తెలుగు)</option>
                  <option value="ta-IN">Tamil (தமிழ்)</option>
                  <option value="es-ES">Spanish (Español)</option>
                </select>

                <div style={{ marginTop: "6px", fontSize: "11px", color: isNative ? "var(--green)" : "var(--text-secondary)" }}>
                  {isNative
                    ? `Native voice ready${detectedVoiceName ? `: ${detectedVoiceName}` : ""}`
                    : "Universal phonetic readout active"}
                </div>

                {ttsNotice && (
                  <div style={{ marginTop: "6px", fontSize: "11px", color: "var(--red)" }}>
                    {ttsNotice}
                  </div>
                )}

                <div style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "10px" }}>
                  <div style={{ flex: 1, display: "flex", gap: "4px" }}>
                    {[0.8, 1.0, 1.2].map((rate) => (
                      <button
                        key={rate}
                        type="button"
                        onClick={() => setSpeechRate(rate)}
                        aria-pressed={speechRate === rate}
                        style={{
                          flex: 1,
                          padding: "6px 4px",
                          fontSize: "11px",
                          fontWeight: 600,
                          borderRadius: "6px",
                          border: speechRate === rate ? "1.5px solid var(--blue)" : "1px solid var(--border)",
                          backgroundColor: speechRate === rate ? "var(--blue-dim)" : "var(--card-bg)",
                          color: speechRate === rate ? "var(--blue)" : "var(--text-secondary)",
                          cursor: "pointer",
                        }}
                      >
                        {rate}x
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={isSpeaking ? stopSpeaking : testVoiceSample}
                    style={{
                      padding: "6px 12px",
                      borderRadius: "8px",
                      backgroundColor: isSpeaking ? "var(--red)" : "var(--blue)",
                      color: "#ffffff",
                      fontWeight: 600,
                      fontSize: "12px",
                      border: "none",
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {isSpeaking ? "Stop" : "Test Voice"}
                  </button>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div
              style={{
                padding: "12px 20px",
                backgroundColor: "var(--surface)",
                borderTop: "1px solid var(--border)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <button
                type="button"
                onClick={resetDefaults}
                style={{
                  background: "none",
                  border: "none",
                  color: "var(--text-secondary)",
                  fontSize: "12px",
                  fontWeight: 600,
                  cursor: "pointer",
                  padding: "4px 6px",
                }}
              >
                Reset Defaults
              </button>
              <span style={{ fontSize: "11px", color: "var(--text-muted)" }}>
                Shortcut: Alt + A
              </span>
            </div>
          </div>
        </>
      )}
    </>
  );
}
