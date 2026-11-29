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
  batchNumber?: string | null;
  expiryDate?: string | null;
  regulatorySchedule?: string | null;
  isExpired?: boolean | null;
}

export default function ProductOverview({
  name,
  manufacturer,
  dosageForm,
  confidence,
  confidenceDetails,
  sourceImage,
  batchNumber,
  expiryDate,
  regulatorySchedule,
  isExpired,
}: ProductOverviewProps) {
  const [showBreakdown, setShowBreakdown] = useState(false);
  const isVerified = confidence >= 0.9;
  const hasStripMetadata = Boolean(batchNumber || expiryDate || regulatorySchedule);
  const isControlledSchedule = Boolean(
    regulatorySchedule && /schedule\s*(h1|h|x)\b/i.test(regulatorySchedule)
  );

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

            {hasStripMetadata && (
              <div style={{ marginTop: "10px", display: "flex", flexDirection: "column", gap: "6px" }}>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                  {regulatorySchedule && (
                    <span
                      style={{
                        fontSize: "11.5px",
                        fontWeight: 700,
                        padding: "3px 9px",
                        borderRadius: "6px",
                        backgroundColor: isControlledSchedule ? "var(--red-dim)" : "var(--surface-alt)",
                        color: isControlledSchedule ? "var(--red)" : "var(--text-secondary)",
                        border: `1px solid ${isControlledSchedule ? "var(--border-red)" : "var(--border)"}`,
                      }}
                    >
                      {regulatorySchedule}
                    </span>
                  )}

                  {batchNumber && (
                    <span
                      style={{
                        fontSize: "11.5px",
                        fontWeight: 600,
                        fontFamily: "var(--font-mono)",
                        padding: "3px 9px",
                        borderRadius: "6px",
                        backgroundColor: "var(--surface-alt)",
                        color: "var(--text-primary)",
                        border: "1px solid var(--border)",
                      }}
                    >
                      B.No. {batchNumber}
                    </span>
                  )}

                  {expiryDate && (
                    <span
                      role={isExpired ? "alert" : undefined}
                      style={{
                        fontSize: "11.5px",
                        fontWeight: 700,
                        fontFamily: "var(--font-mono)",
                        padding: "3px 9px",
                        borderRadius: "6px",
                        backgroundColor: isExpired ? "var(--red-dim)" : "var(--surface-blue)",
                        color: isExpired ? "var(--red)" : "var(--blue)",
                        border: `1px solid ${isExpired ? "var(--border-red)" : "var(--blue-border)"}`,
                      }}
                    >
                      EXP {expiryDate}{isExpired ? " • EXPIRED" : ""}
                    </span>
                  )}
                </div>
                <span style={{ fontSize: "11px", color: "var(--text-muted)" }}>
                  OCR Detected — Verify on Physical Strip
                </span>
              </div>
            )}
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
                padding: "8px 4px",
                minHeight: "44px",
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
