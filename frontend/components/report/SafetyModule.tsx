"use client";

import React, { useState } from "react";
import { IcoShield } from "../Icons";
import { simplifyClinicalItems, simplifyPurposeSummary } from "@/lib/clinicalSimplifier";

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
  const [showFullDetails, setShowFullDetails] = useState(false);

  const { points: purposePoints, genericNote } = simplifyPurposeSummary(profile.purpose_summary);
  const simpleContraindications = simplifyClinicalItems(profile.contraindications, 5);
  const simplePrecautions = simplifyClinicalItems(profile.precautions, 5);
  const simpleSideEffects = simplifyClinicalItems(profile.adverse_effects, 5);

  const displayedContraindications = showFullDetails
    ? profile.contraindications
    : simpleContraindications;
  const displayedPrecautions = showFullDetails ? profile.precautions : simplePrecautions;
  const displayedSideEffects = showFullDetails ? profile.adverse_effects : simpleSideEffects;

  const hasHiddenDetails =
    profile.contraindications.length > simpleContraindications.length ||
    profile.precautions.length > simplePrecautions.length ||
    profile.adverse_effects.length > simpleSideEffects.length ||
    profile.purpose_summary.length > 350;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      {/* Clean Purpose Summary */}
      {(purposePoints.length > 0 || profile.purpose_summary) && (
        <div
          style={{
            backgroundColor: "var(--card-bg)",
            borderRadius: "14px",
            padding: "20px 24px",
            border: "1px solid var(--border)",
            boxShadow: "var(--shadow-sm)",
          }}
        >
          <h2
            style={{
              fontSize: "16px",
              fontWeight: 700,
              color: "var(--text-primary)",
              margin: "0 0 10px 0",
              display: "flex",
              alignItems: "center",
              gap: "8px",
            }}
          >
            <IcoShield size={18} color="var(--blue)" />
            <span>What This Medicine Is Used For</span>
          </h2>

          {purposePoints.length > 0 && !showFullDetails ? (
            <ul
              style={{
                paddingLeft: "20px",
                margin: 0,
                color: "var(--text-secondary)",
                fontSize: "14px",
                lineHeight: 1.6,
                display: "flex",
                flexDirection: "column",
                gap: "6px",
              }}
            >
              {purposePoints.map((pt, idx) => (
                <li key={idx}>{pt}</li>
              ))}
            </ul>
          ) : (
            <p style={{ color: "var(--text-secondary)", fontSize: "14px", lineHeight: 1.6, margin: 0 }}>
              {profile.purpose_summary}
            </p>
          )}

          {genericNote && (
            <div
              style={{
                marginTop: "12px",
                padding: "8px 12px",
                borderRadius: "8px",
                backgroundColor: "var(--surface-blue)",
                border: "1px solid var(--blue-border)",
                color: "var(--blue)",
                fontSize: "13px",
                fontWeight: 500,
              }}
            >
              <strong>Generic Availability:</strong> {genericNote}
            </div>
          )}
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
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "10px",
            marginBottom: "16px",
          }}
        >
          <h3
            style={{
              fontSize: "18px",
              fontWeight: 700,
              color: "var(--red)",
              margin: 0,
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

          {hasHiddenDetails && (
            <button
              type="button"
              onClick={() => setShowFullDetails((prev) => !prev)}
              style={{
                backgroundColor: "var(--card-bg)",
                color: "var(--text-primary)",
                border: "1px solid var(--border)",
                borderRadius: "6px",
                padding: "4px 10px",
                fontSize: "12px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {showFullDetails ? "Show Simplified View" : "Show Full Technical Label"}
            </button>
          )}
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "24px" }}>
          {displayedContraindications.length > 0 && (
            <div style={{ flex: "1 1 280px" }}>
              <h4 style={{ fontSize: "12.5px", fontWeight: 700, color: "var(--red)", textTransform: "uppercase", letterSpacing: "0.05em", margin: "0 0 8px 0" }}>
                Do Not Use If (Contraindications)
              </h4>
              <ul style={{ paddingLeft: "20px", margin: 0, color: "var(--text-primary)", fontSize: "14px", lineHeight: 1.55, display: "flex", flexDirection: "column", gap: "6px" }}>
                {displayedContraindications.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {displayedPrecautions.length > 0 && (
            <div style={{ flex: "1 1 280px" }}>
              <h4 style={{ fontSize: "12.5px", fontWeight: 700, color: "var(--red)", textTransform: "uppercase", letterSpacing: "0.05em", margin: "0 0 8px 0" }}>
                Key Precautions
              </h4>
              <ul style={{ paddingLeft: "20px", margin: 0, color: "var(--text-primary)", fontSize: "14px", lineHeight: 1.55, display: "flex", flexDirection: "column", gap: "6px" }}>
                {displayedPrecautions.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {displayedSideEffects.length > 0 && (
            <div style={{ flex: "1 1 100%", marginTop: "4px" }}>
              <h4 style={{ fontSize: "12.5px", fontWeight: 700, color: "var(--red)", textTransform: "uppercase", letterSpacing: "0.05em", margin: "0 0 8px 0" }}>
                Possible Side Effects
              </h4>
              <ul style={{ paddingLeft: "20px", margin: 0, color: "var(--text-primary)", fontSize: "14px", lineHeight: 1.55, display: "flex", flexDirection: "column", gap: "6px" }}>
                {displayedSideEffects.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
