import React from "react";
import { IcoShield } from "../Icons";
import StructuredText from "./StructuredText";

export interface SafetyProfile {
  purpose_summary: string;
  precautions: string[];
  contraindications: string[];
  adverse_effects: string[];
}

interface SafetyModuleProps {
  profile: SafetyProfile;
}

export default function SafetyModule({ profile }: SafetyModuleProps) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      {/* Neutral Clinical Purpose Summary */}
      {profile.purpose_summary && (
        <div
          style={{
            backgroundColor: "var(--card-bg)",
            borderRadius: "14px",
            padding: "20px 24px",
            border: "1px solid var(--border)",
            boxShadow: "var(--shadow-sm)",
          }}
        >
          <h2 style={{ fontSize: "16px", fontWeight: 700, color: "var(--text-primary)", margin: "0 0 6px 0", display: "flex", alignItems: "center", gap: "8px" }}>
            <IcoShield size={18} color="var(--blue)" />
            <span>What This Medicine Is Used For</span>
          </h2>
          <div style={{ color: "var(--text-secondary)", fontSize: "14.5px", lineHeight: 1.6 }}>
            <StructuredText text={profile.purpose_summary} />
          </div>
        </div>
      )}

      {/* Critical Warnings, Precautions & Side Effects */}
      <div
        style={{
          backgroundColor: "var(--red-dim)",
          borderRadius: "14px",
          padding: "24px",
          border: "1px solid var(--border-red)",
        }}
      >
        <h3
          style={{
            fontSize: "18px",
            fontWeight: 700,
            color: "var(--red)",
            margin: "0 0 16px 0",
            display: "flex",
            alignItems: "center",
            gap: "10px",
          }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
            <line x1="12" y1="9" x2="12" y2="13" />
            <line x1="12" y1="17" x2="12.01" y2="17" />
          </svg>
          <span>Safety Warnings &amp; Precautions</span>
        </h3>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "24px" }}>
          {profile.contraindications.length > 0 && (
            <div style={{ flex: "1 1 280px" }}>
              <h4 style={{ fontSize: "12.5px", fontWeight: 700, color: "var(--red)", textTransform: "uppercase", letterSpacing: "0.05em", margin: "0 0 8px 0" }}>
                Do Not Use If (Contraindications)
              </h4>
              <ul style={{ paddingLeft: "20px", margin: 0, color: "var(--text-primary)", fontSize: "14px", lineHeight: 1.55, display: "flex", flexDirection: "column", gap: "6px" }}>
                {profile.contraindications.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {profile.precautions.length > 0 && (
            <div style={{ flex: "1 1 280px" }}>
              <h4 style={{ fontSize: "12.5px", fontWeight: 700, color: "var(--red)", textTransform: "uppercase", letterSpacing: "0.05em", margin: "0 0 8px 0" }}>
                Key Precautions
              </h4>
              <ul style={{ paddingLeft: "20px", margin: 0, color: "var(--text-primary)", fontSize: "14px", lineHeight: 1.55, display: "flex", flexDirection: "column", gap: "6px" }}>
                {profile.precautions.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {profile.adverse_effects.length > 0 && (
            <div style={{ flex: "1 1 100%", marginTop: "4px" }}>
              <h4 style={{ fontSize: "12.5px", fontWeight: 700, color: "var(--red)", textTransform: "uppercase", letterSpacing: "0.05em", margin: "0 0 8px 0" }}>
                Possible Side Effects
              </h4>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                {profile.adverse_effects.map((item, idx) => (
                  <span
                    key={idx}
                    style={{
                      backgroundColor: "var(--card-bg)",
                      color: "var(--text-primary)",
                      padding: "4px 10px",
                      borderRadius: "6px",
                      fontSize: "12.5px",
                      fontWeight: 500,
                      border: "1px solid var(--border-red)",
                    }}
                  >
                    {item}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
