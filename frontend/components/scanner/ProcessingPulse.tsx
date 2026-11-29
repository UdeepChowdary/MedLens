"use client";

import React from "react";
import { IcoCheck, IcoScan, IcoBrain, IcoShield, IcoFile, IcoX } from "../Icons";

export interface PipelineStage {
  id: string;
  label: string;
  detail: string;
  icon: React.ComponentType<{ size?: number; color?: string }>;
}

export const PIPELINE_STAGES: PipelineStage[] = [
  {
    id: "diagnostics",
    label: "Image Clarity & Diagnostics",
    detail: "Laplacian blur variance check (σ² ≥ 100), EXIF auto-rotation & SHA-256 digest",
    icon: IcoScan,
  },
  {
    id: "ocr",
    label: "Packaging Text OCR Extraction",
    detail: "Reading medicine brand name, active salts, and strength panel",
    icon: IcoFile,
  },
  {
    id: "normalize",
    label: "Chemical Salt & INN Normalization",
    detail: "Mapping detected pharmaceutical salts to canonical INN registry",
    icon: IcoBrain,
  },
  {
    id: "verify",
    label: "Pharmacopeial & Monograph Grounding",
    detail: "Cross-referencing openFDA labels, PubChem CIDs & Indian Pharmacopoeia",
    icon: IcoShield,
  },
  {
    id: "report",
    label: "Verification Report Generation",
    detail: "Compiling confidence breakdown, safety checks, and audit trail",
    icon: IcoCheck,
  },
];

interface ProcessingPulseProps {
  currentStageIndex: number;
  progressPercent: number;
  stageMessage?: string;
  isCompleted?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onCancel?: () => void;
}

export default function ProcessingPulse({
  currentStageIndex,
  progressPercent,
  stageMessage,
  isCompleted = false,
  error = null,
  onRetry,
  onCancel,
}: ProcessingPulseProps) {
  const clampedScale = Math.max(0, Math.min(1, progressPercent / 100));

  return (
    <div
      style={{
        width: "100%",
        maxWidth: "580px",
        margin: "0 auto",
        padding: "32px",
        borderRadius: "16px",
        backgroundColor: "var(--card-bg)",
        boxShadow: "var(--shadow-md)",
        border: "1px solid var(--border)",
      }}
    >
      {/* Top Status Icon & Pulse */}
      <div style={{ display: "flex", justifyContent: "center", marginBottom: "24px" }}>
        <div style={{ position: "relative" }}>
          {!error && !isCompleted && (
            <div
              style={{
                position: "absolute",
                inset: 0,
                borderRadius: "50%",
                backgroundColor: "var(--blue-dim)",
                animation: "ping 1.5s cubic-bezier(0, 0, 0.2, 1) infinite",
              }}
            />
          )}
          <div
            style={{
              position: "relative",
              backgroundColor: error ? "var(--red)" : isCompleted ? "var(--green-bright)" : "var(--blue)",
              padding: "16px",
              borderRadius: "50%",
              boxShadow: "var(--shadow-md)",
              transition: "background-color 300ms ease",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {error ? (
              <IcoX size={32} color="#ffffff" />
            ) : isCompleted ? (
              <IcoCheck size={32} color="#ffffff" />
            ) : (
              <IcoBrain size={32} color="#ffffff" />
            )}
          </div>
        </div>
      </div>

      {/* Header & Subtitle */}
      <div style={{ textAlign: "center", marginBottom: "24px" }}>
        <h3
          style={{
            fontSize: "20px",
            fontWeight: 700,
            color: error ? "var(--red)" : "var(--text-primary)",
            marginBottom: "6px",
          }}
        >
          {error
            ? "Analysis Interrupted"
            : isCompleted
            ? "Verification Report Ready"
            : "Analyzing Medicine Composition..."}
        </h3>
        <p aria-live="polite" style={{ fontSize: "14px", color: "var(--text-secondary)" }}>
          {error
            ? "Review the diagnostic message below and try again."
            : stageMessage || "Extraction and pharmacopeia verification in progress"}
        </p>
      </div>

      {/* Overall Progress Bar (composited transform scaleX) */}
      {!error && (
        <div style={{ marginBottom: "24px" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: "12px",
              fontWeight: 600,
              color: "var(--text-secondary)",
              marginBottom: "8px",
            }}
          >
            <span>Verification Progress</span>
            <span style={{ fontFamily: "var(--font-mono)" }}>{Math.min(100, Math.round(progressPercent))}%</span>
          </div>
          <div
            role="progressbar"
            aria-label="Verification Progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.min(100, Math.max(0, Math.round(progressPercent)))}
            style={{
              width: "100%",
              height: "8px",
              backgroundColor: "var(--surface-alt)",
              borderRadius: "9999px",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                width: "100%",
                height: "100%",
                transform: `scaleX(${clampedScale})`,
                transformOrigin: "left center",
                backgroundColor: isCompleted ? "var(--green-bright)" : "var(--blue)",
                borderRadius: "9999px",
                transition: "transform 400ms cubic-bezier(0.16, 1, 0.3, 1), background-color 300ms ease",
              }}
            />
          </div>
        </div>
      )}

      {/* Error Card */}
      {error && (
        <div
          role="alert"
          style={{
            marginBottom: "24px",
            padding: "16px",
            backgroundColor: "var(--red-dim)",
            border: "1px solid var(--border-red)",
            borderRadius: "10px",
            color: "var(--red)",
            fontSize: "14px",
            lineHeight: 1.5,
          }}
        >
          <strong>Diagnostic Error:</strong> {error}
          {onRetry && (
            <div style={{ marginTop: "12px" }}>
              <button
                type="button"
                onClick={onRetry}
                style={{
                  padding: "8px 16px",
                  fontSize: "13px",
                  fontWeight: 600,
                  backgroundColor: "var(--red)",
                  color: "#ffffff",
                  border: "none",
                  borderRadius: "8px",
                  cursor: "pointer",
                }}
              >
                Try Another Scan
              </button>
            </div>
          )}
        </div>
      )}

      {/* Pipeline Stage List */}
      <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
        {PIPELINE_STAGES.map((stage, index) => {
          const isPast = isCompleted || index < currentStageIndex;
          const isCurrent = !isCompleted && index === currentStageIndex;
          const isPending = !isCompleted && index > currentStageIndex;
          const Icon = stage.icon;

          let iconColor = "var(--text-muted)";
          if (isPast) iconColor = "var(--green)";
          else if (isCurrent) iconColor = "var(--blue)";

          return (
            <div
              key={stage.id}
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: "14px",
                opacity: isPending ? 0.45 : 1,
                transition: "opacity 300ms ease",
              }}
            >
              <div
                style={{
                  width: "34px",
                  height: "34px",
                  borderRadius: "50%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  border: "2px solid",
                  borderColor: isPast ? "var(--green)" : isCurrent ? "var(--blue)" : "var(--border)",
                  backgroundColor: isPast ? "var(--surface-green)" : isCurrent ? "var(--blue-dim)" : "transparent",
                  flexShrink: 0,
                }}
              >
                {isPast ? <IcoCheck size={17} color="var(--green)" /> : <Icon size={17} color={iconColor} />}
              </div>

              <div style={{ flex: 1 }}>
                <p
                  style={{
                    fontSize: "14px",
                    fontWeight: isCurrent ? 600 : 500,
                    color: isPast ? "var(--text-primary)" : isCurrent ? "var(--blue)" : "var(--text-secondary)",
                    marginBottom: "2px",
                  }}
                >
                  {stage.label}
                </p>
                <p style={{ fontSize: "12px", color: "var(--text-muted)", lineHeight: 1.4 }}>{stage.detail}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Cancel Action during live processing */}
      {!error && !isCompleted && onCancel && (
        <div style={{ marginTop: "24px", display: "flex", justifyContent: "center" }}>
          <button
            type="button"
            onClick={onCancel}
            style={{
              padding: "8px 18px",
              borderRadius: "8px",
              border: "1px solid var(--border)",
              backgroundColor: "var(--surface)",
              color: "var(--text-secondary)",
              fontSize: "13px",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Cancel Scan
          </button>
        </div>
      )}
    </div>
  );
}
