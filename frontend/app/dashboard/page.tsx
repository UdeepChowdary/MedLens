"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { IcoScan, IcoArrow, IcoShield } from "@/components/Icons";
import { useAuth } from "@/context/AuthContext";
import { getAnalyses, AnalysisSummary } from "@/lib/api";

export default function DashboardOverviewPage() {
  const { user } = useAuth();
  const [recentScans, setRecentScans] = useState<AnalysisSummary[]>([]);
  const [isLoadingScans, setIsLoadingScans] = useState(true);
  const [scansError, setScansError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getAnalyses(4, controller.signal).then(({ data, error }) => {
      if (controller.signal.aborted) return;
      if (error && error.error_code !== "ERR_ABORTED") {
        setScansError(error.message || "Could not load recent scan history.");
      } else if (data && data.length > 0) {
        setRecentScans(data);
        setScansError(null);
      }
      setIsLoadingScans(false);
    });
    return () => {
      controller.abort();
    };
  }, []);

  const displayName = user?.displayName || (user?.email ? user.email.split("@")[0] : "User");

  return (
    <div style={{ padding: "32px 24px", maxWidth: "1000px", margin: "0 auto" }}>
      <h1 style={{ fontSize: "28px", fontWeight: 700, color: "var(--text-primary)", marginBottom: "8px" }}>
        Welcome back, {displayName}
      </h1>
      <p style={{ color: "var(--text-secondary)", marginBottom: "32px" }}>
        Overview of your medicine packaging verification hub and personal safety profile.
      </p>

      {/* Quick Actions */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))", gap: "20px", marginBottom: "40px" }}>
        <Link href="/dashboard/scan" style={{ textDecoration: "none" }}>
          <div
            style={{
              backgroundColor: "var(--blue)",
              borderRadius: "16px",
              padding: "24px",
              color: "#ffffff",
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-start",
              gap: "16px",
              boxShadow: "0 10px 25px -5px rgba(37, 99, 235, 0.28)",
              height: "100%",
            }}
          >
            <div style={{ backgroundColor: "rgba(255, 255, 255, 0.2)", padding: "12px", borderRadius: "12px" }}>
              <IcoScan size={26} color="#ffffff" />
            </div>
            <div>
              <h2 style={{ fontSize: "17px", fontWeight: 700, color: "#ffffff", marginBottom: "4px" }}>
                Scan Medicine Packaging
              </h2>
              <p style={{ fontSize: "13px", opacity: 0.92, lineHeight: 1.45, margin: 0 }}>
                Identify active salts and verify packaging safety instantly.
              </p>
            </div>
          </div>
        </Link>

        <Link href="/dashboard/profile" style={{ textDecoration: "none" }}>
          <div
            className="card-hover"
            style={{
              backgroundColor: "var(--card-bg)",
              padding: "24px",
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-start",
              gap: "16px",
              height: "100%",
            }}
          >
            <div style={{ backgroundColor: "var(--blue-dim)", padding: "12px", borderRadius: "12px" }}>
              <IcoShield size={26} color="var(--blue)" />
            </div>
            <div>
              <h2 style={{ fontSize: "17px", fontWeight: 700, color: "var(--text-primary)", marginBottom: "4px" }}>
                Health Profile &amp; AI Key
              </h2>
              <p style={{ fontSize: "13px", color: "var(--text-secondary)", lineHeight: 1.45, margin: 0 }}>
                Configure allergies, conditions, and optional Gemini API key.
              </p>
            </div>
          </div>
        </Link>

        <Link href="/dashboard/compare" style={{ textDecoration: "none" }}>
          <div
            className="card-hover"
            style={{
              backgroundColor: "var(--card-bg)",
              padding: "24px",
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-start",
              gap: "16px",
              height: "100%",
            }}
          >
            <div style={{ backgroundColor: "var(--blue-dim)", padding: "12px", borderRadius: "12px" }}>
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--blue)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <line x1="8" y1="6" x2="21" y2="6" />
                <line x1="8" y1="12" x2="21" y2="12" />
                <line x1="8" y1="18" x2="21" y2="18" />
                <line x1="3" y1="6" x2="3.01" y2="6" />
                <line x1="3" y1="12" x2="3.01" y2="12" />
                <line x1="3" y1="18" x2="3.01" y2="18" />
              </svg>
            </div>
            <div>
              <h2 style={{ fontSize: "17px", fontWeight: 700, color: "var(--text-primary)", marginBottom: "4px" }}>
                Compare by Condition
              </h2>
              <p style={{ fontSize: "13px", color: "var(--text-secondary)", lineHeight: 1.45, margin: 0 }}>
                Find bioequivalent brands and generic savings across 8 ailments.
              </p>
            </div>
          </div>
        </Link>
      </div>

      {/* Recent Scans Section */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
        <h2 style={{ fontSize: "20px", fontWeight: 700, color: "var(--text-primary)", margin: 0 }}>
          Recent Packaging Scans
        </h2>
        <Link href="/dashboard/history" style={{ fontSize: "13.5px", fontWeight: 600, color: "var(--blue)", textDecoration: "none" }}>
          View all in history →
        </Link>
      </div>

      <div
        style={{
          backgroundColor: "var(--card-bg)",
          border: "1px solid var(--border)",
          borderRadius: "16px",
          overflow: "hidden",
          boxShadow: "var(--shadow-sm)",
          marginBottom: "32px",
        }}
      >
        {isLoadingScans ? (
          <div style={{ padding: "36px", textAlign: "center", color: "var(--text-secondary)", fontSize: "14px" }}>
            Loading recent analyses...
          </div>
        ) : scansError ? (
          <div role="alert" style={{ padding: "28px 24px", textAlign: "center" }}>
            <p style={{ fontSize: "14px", fontWeight: 600, color: "var(--red)", marginBottom: "8px" }}>
              {scansError}
            </p>
            <Link href="/dashboard/scan" className="btn-primary" style={{ padding: "9px 18px", fontSize: "13px", textDecoration: "none" }}>
              Open Scanner
            </Link>
          </div>
        ) : recentScans.length > 0 ? (
          recentScans.map((item, i) => (
            <Link key={item.analysis_id} href={`/dashboard/results/${item.analysis_id}`} style={{ textDecoration: "none" }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "12px",
                  flexWrap: "wrap",
                  padding: "16px 24px",
                  borderBottom: i !== recentScans.length - 1 ? "1px solid var(--border)" : "none",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
                  <div
                    style={{
                      width: "44px",
                      height: "44px",
                      backgroundColor: "var(--surface-blue)",
                      borderRadius: "10px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <IcoScan size={20} color="var(--blue)" />
                  </div>
                  <div>
                    <h3 style={{ fontWeight: 600, color: "var(--text-primary)", fontSize: "15px", marginBottom: "2px" }}>
                      {item.detected_name || "Prescription Packaging"}
                    </h3>
                    <p style={{ fontSize: "12px", color: "var(--text-secondary)", margin: 0 }}>
                      {item.active_ingredients?.join(", ") || "Active salts verified"} • {new Date(item.created_at).toLocaleDateString()}
                    </p>
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
                  <span
                    style={{
                      fontSize: "12px",
                      fontWeight: 600,
                      color: item.status === "verified" ? "var(--green)" : "var(--blue)",
                      backgroundColor: item.status === "verified" ? "var(--surface-green)" : "var(--surface-blue)",
                      border: `1px solid ${item.status === "verified" ? "var(--border-green)" : "var(--blue-border)"}`,
                      padding: "4px 10px",
                      borderRadius: "6px",
                    }}
                  >
                    {item.status === "verified" ? "Verified" : "Processed"}
                  </span>
                  <IcoArrow size={16} color="var(--text-muted)" />
                </div>
              </div>
            </Link>
          ))
        ) : (
          <div style={{ padding: "40px 24px", textAlign: "center" }}>
            <div style={{ width: "48px", height: "48px", borderRadius: "50%", backgroundColor: "var(--surface-blue)", margin: "0 auto 12px", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <IcoScan size={24} color="var(--blue)" />
            </div>
            <h3 style={{ fontSize: "16px", fontWeight: 700, color: "var(--text-primary)", marginBottom: "4px" }}>
              No scans recorded yet
            </h3>
            <p style={{ fontSize: "13.5px", color: "var(--text-secondary)", maxWidth: "420px", margin: "0 auto 20px" }}>
              Snap or upload your first blister pack or medicine label to see active ingredients and safety checks.
            </p>
            <Link href="/dashboard/scan" className="btn-primary" style={{ padding: "10px 20px", fontSize: "13.5px", textDecoration: "none" }}>
              Start First Scan
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
