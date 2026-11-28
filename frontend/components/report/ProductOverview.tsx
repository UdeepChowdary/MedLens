"use client";

import React, { useState } from "react";
import Badge from "../ui/Badge";
import { IcoShield } from "../Icons";
import type { MultidimensionalConfidence } from "@/lib/api";

interface ProductOverviewProps {
  name: string;
  manufacturer: string;
  dosageForm: string;
  confidence: number;
  confidenceDetails?: MultidimensionalConfidence;
  sourceImage?: string | null;
}

export default function ProductOverview({
  name,
  manufacturer,
  dosageForm,
  confidence,
  confidenceDetails,
  sourceImage,
}: ProductOverviewProps) {
  const [showBreakdown, setShowBreakdown] = useState(false);
  const isVerified = confidence >= 0.9;

  const dimensions = confidenceDetails
    ? [
        { label: "OCR Text Clarity", value: confidenceDetails.ocr_quality, hint: "Packaging readability & blur check" },
        { label: "Salt Extraction", value: confidenceDetails.extraction_quality, hint: "Active chemical & dosage parsing" },
        { label: "Identity Match", value: confidenceDetails.identity_confidence, hint: "Brand & canonical INN resolution" },
        { label: "Monograph Coverage", value: confidenceDetails.evidence_coverage, hint: "Pharmacopeia citation grounding" },
      ]
    : [];

  return (
    <div
      style={{
        backgroundColor: "var(--card-bg)",
        borderRadius: "16px",
        padding: "28px",
        boxShadow: "var(--shadow-sm)",
        border: "1px solid var(--border)",
        marginBottom: "24px",
      }}
    >
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-start", gap: "20px" }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: "16px", flex: "1 1 300px" }}>
          {sourceImage && (
            <div
              style={{
                width: "76px",
                height: "76px",
                borderRadius: "12px",
                overflow: "hidden",
                border: "1px solid var(--border)",
                backgroundColor: "var(--surface)",
                flexShrink: 0,
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={sourceImage} alt={`Scanned packaging for ${name}`} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            </div>
          )}

          <div>
            <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "8px" }}>
              <h1 style={{ fontSize: "28px", fontWeight: 700, color: "var(--text-primary)", margin: 0 }}>{name}</h1>
              <Badge status={isVerified ? "verified" : "medium"} label={isVerified ? "Verified Product" : "Medium Confidence"} />
            </div>
            <p style={{ color: "var(--text-secondary)", fontSize: "16px", margin: 0 }}>
              {manufacturer} • {dosageForm}
            </p>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-end",
            gap: "6px",
            backgroundColor: "var(--surface)",
            padding: "14px 18px",
            borderRadius: "12px",
            border: "1px solid var(--border)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <div
              style={{
                width: "42px",
                height: "42px",
                borderRadius: "50%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: "var(--blue-dim)",
                color: "var(--blue)",
              }}
            >
              <IcoShield size={21} color="var(--blue)" />
            </div>
            <div>
              <p style={{ fontSize: "12.5px", color: "var(--text-secondary)", fontWeight: 500, margin: 0 }}>
                Identity Confidence
              </p>
              <p style={{ fontSize: "22px", fontWeight: 700, color: "var(--text-primary)", fontFamily: "var(--font-mono)", margin: 0 }}>
                {(confidence * 100).toFixed(0)}%
              </p>
            </div>
          </div>

          {confidenceDetails && (
            <button
              type="button"
              onClick={() => setShowBreakdown((prev) => !prev)}
              aria-expanded={showBreakdown}
              style={{
                background: "none",
                border: "none",
                padding: 0,
                fontSize: "12px",
                fontWeight: 600,
                color: "var(--blue)",
                cursor: "pointer",
              }}
            >
              {showBreakdown ? "Hide 4-metric breakdown ▲" : "View 4-metric breakdown ▼"}
            </button>
          )}
        </div>
      </div>

      {/* Expandable 4-Dimensional Confidence Breakdown */}
      {showBreakdown && dimensions.length > 0 && (
        <div
          style={{
            marginTop: "20px",
            paddingTop: "18px",
            borderTop: "1px solid var(--border)",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
            gap: "14px",
          }}
        >
          {dimensions.map((dim) => {
            const pct = Math.max(0, Math.min(100, Math.round(dim.value * 100)));
            const barColor = pct >= 85 ? "var(--green)" : pct >= 65 ? "var(--blue)" : "var(--amber)";
            return (
              <div
                key={dim.label}
                style={{
                  backgroundColor: "var(--surface)",
                  border: "1px solid var(--border)",
                  borderRadius: "10px",
                  padding: "12px 14px",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: "6px" }}>
                  <span style={{ fontSize: "12.5px", fontWeight: 600, color: "var(--text-primary)" }}>{dim.label}</span>
                  <span style={{ fontSize: "12.5px", fontWeight: 700, color: barColor, fontFamily: "var(--font-mono)" }}>
                    {pct}%
                  </span>
                </div>
                <div
                  style={{
                    width: "100%",
                    height: "6px",
                    backgroundColor: "var(--surface-alt)",
                    borderRadius: "9999px",
                    overflow: "hidden",
                    marginBottom: "6px",
                  }}
                >
                  <div
                    style={{
                      width: "100%",
                      height: "100%",
                      transform: `scaleX(${pct / 100})`,
                      transformOrigin: "left center",
                      backgroundColor: barColor,
                      borderRadius: "9999px",
                      transition: "transform 300ms cubic-bezier(0.16, 1, 0.3, 1)",
                    }}
                  />
                </div>
                <div style={{ fontSize: "11px", color: "var(--text-muted)", lineHeight: 1.35 }}>{dim.hint}</div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
