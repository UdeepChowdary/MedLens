"use client";

import React from "react";
import { useBackendStatus } from "@/context/BackendStatusContext";

export default function BackendStatusBanner() {
  const { status, elapsedSeconds, progress, bannerVisible, dismiss, retry } = useBackendStatus();

  if (!bannerVisible) {
    return null;
  }

  const isWaking = status === "waking";
  const isReady = status === "ready";
  const isTimeout = status === "timeout";

  const palette = isReady
    ? {
        bg: "var(--surface-green)",
        border: "var(--border-green)",
        text: "var(--green)",
      }
    : isTimeout
      ? {
          bg: "var(--red-dim)",
          border: "var(--border-red)",
          text: "var(--red)",
        }
      : {
          bg: "var(--surface-amber)",
          border: "var(--border-amber)",
          text: "var(--amber)",
        };

  return (
    <div
      role={isTimeout ? "alert" : "status"}
      aria-live={isTimeout ? "assertive" : "polite"}
      className="backend-status-banner print-hide"
      style={{
        width: "100%",
        backgroundColor: palette.bg,
        borderBottom: `1px solid ${palette.border}`,
        color: palette.text,
        fontSize: "13px",
        fontWeight: 600,
        lineHeight: 1.35,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
          padding: "8px 18px",
          minHeight: "38px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0, flexWrap: "wrap" }}>
          {isWaking && (
            <span
              aria-hidden="true"
              style={{
                width: "13px",
                height: "13px",
                borderRadius: "50%",
                border: "2px solid var(--border-amber)",
                borderTopColor: "var(--amber)",
                animation: "spin 0.85s linear infinite",
                flexShrink: 0,
              }}
            />
          )}

          {isReady && (
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              style={{ flexShrink: 0 }}
            >
              <polyline points="20 6 9 17 4 12" />
            </svg>
          )}

          {isTimeout && (
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              style={{ flexShrink: 0 }}
            >
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
          )}

          {isWaking && (
            <span>
              Waking up API server &middot;{" "}
              <span style={{ fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums" }}>
                {elapsedSeconds}s
              </span>{" "}
              elapsed &middot; usually 40–60s
            </span>
          )}

          {isReady && <span>API server ready</span>}

          {isTimeout && (
            <span>
              API server did not respond after{" "}
              <span style={{ fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums" }}>
                {elapsedSeconds}s
              </span>
              .
            </span>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
          {isTimeout && (
            <button
              type="button"
              onClick={retry}
              style={{
                backgroundColor: "var(--card-bg)",
                color: "var(--red)",
                border: "1px solid var(--border-red)",
                borderRadius: "6px",
                padding: "4px 12px",
                fontSize: "12.5px",
                fontWeight: 700,
                cursor: "pointer",
                minHeight: "28px",
              }}
            >
              Retry
            </button>
          )}

          {isWaking && (
            <button
              type="button"
              onClick={dismiss}
              aria-label="Dismiss API wake-up banner"
              style={{
                background: "transparent",
                border: "none",
                color: "var(--amber)",
                cursor: "pointer",
                padding: "2px 6px",
                borderRadius: "6px",
                fontSize: "15px",
                lineHeight: 1,
                minWidth: "28px",
                minHeight: "28px",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {isWaking && (
        <div
          role="progressbar"
          aria-label="API server wake-up progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress)}
          style={{
            width: "100%",
            height: "3px",
            backgroundColor: "rgba(180, 83, 9, 0.14)",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              width: `${progress}%`,
              height: "100%",
              backgroundColor: "var(--amber)",
              transition: "width 250ms linear",
            }}
          />
        </div>
      )}
    </div>
  );
}
