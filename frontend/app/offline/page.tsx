"use client";

import React from "react";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { useOnlineStatus } from "@/lib/useOnlineStatus";

export default function OfflinePage() {
  const isOnline = useOnlineStatus();

  return (
    <main
      id="main-content"
      style={{
        minHeight: "100dvh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: "32px 24px",
        backgroundColor: "var(--surface)",
        textAlign: "center",
      }}
    >
      <div
        style={{
          maxWidth: "480px",
          width: "100%",
          backgroundColor: "var(--card-bg)",
          border: "1px solid var(--border)",
          borderRadius: "16px",
          padding: "32px 24px",
          boxShadow: "var(--shadow-md)",
        }}
      >
        <div style={{ marginBottom: "20px", display: "flex", justifyContent: "center" }}>
          <Logo />
        </div>

        <h1 style={{ fontSize: "24px", fontWeight: 700, color: "var(--text-primary)", marginBottom: "10px" }}>
          {isOnline ? "Connection Restored" : "You Are Currently Offline"}
        </h1>
        <p style={{ fontSize: "14.5px", color: "var(--text-secondary)", lineHeight: 1.6, marginBottom: "24px" }}>
          {isOnline
            ? "Your internet connection is back. Return to the scanner or dashboard to analyze medicine packaging."
            : "Live OCR extraction, pharmacopeial database lookups, and account actions require an active internet connection."}
        </p>

        <div style={{ display: "flex", gap: "12px", justifyContent: "center", flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="btn-primary"
            style={{ padding: "11px 20px", fontSize: "14px", minHeight: "44px" }}
          >
            Retry Connection
          </button>
          <Link
            href="/"
            className="btn-secondary"
            style={{ padding: "11px 20px", fontSize: "14px", minHeight: "44px", textDecoration: "none" }}
          >
            Back to Home
          </Link>
        </div>
      </div>
    </main>
  );
}
