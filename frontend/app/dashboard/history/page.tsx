"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { IcoScan, IcoArrow } from "@/components/Icons";
import { getAnalyses, deleteAnalysis, AnalysisSummary } from "@/lib/api";
import { useOnlineStatus } from "@/lib/useOnlineStatus";
import { useAuth } from "@/context/AuthContext";
import {
  getSavedDailyMedications,
  isMedicationInDailyList,
  toggleDailyMedication,
} from "@/lib/firebaseSync";
import { buildDailyMedicationLabel } from "@/lib/medications";

export default function HistoryPage() {
  const isOnline = useOnlineStatus();
  const { user } = useAuth();
  const [scans, setScans] = useState<AnalysisSummary[]>([]);
  const [dailyMeds, setDailyMeds] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  const fetchHistory = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true);
    setErrorMessage(null);
    const { data, error } = await getAnalyses(50, signal);
    if (signal?.aborted) return;
    if (error) {
      if (error.error_code !== "ERR_ABORTED") setErrorMessage(error.message);
    } else if (data) {
      setScans(data);
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setDailyMeds(getSavedDailyMedications());
      void fetchHistory(controller.signal);
    }, 0);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [fetchHistory]);

  const handleToggleDailyMed = async (item: AnalysisSummary) => {
    const label = buildDailyMedicationLabel(item.detected_name, item.active_ingredients);
    if (!label) return;
    const { medications } = await toggleDailyMedication(label, user?.uid);
    setDailyMeds(medications);
  };

  const handleDeleteScan = async (analysisId: string) => {
    setDeletingId(analysisId);
    setDeleteError(null);
    const { error } = await deleteAnalysis(analysisId);
    if (error) {
      setDeleteError(error.message || "Failed to delete scan record.");
      setConfirmDeleteId(null);
    } else {
      setScans((prev) => prev.filter((scan) => scan.analysis_id !== analysisId));
      setConfirmDeleteId(null);
    }
    setDeletingId(null);
  };

  const filteredScans = scans.filter((scan) => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    const nameMatch = scan.detected_name.toLowerCase().includes(q);
    const ingMatch = scan.active_ingredients.some((ing) => ing.toLowerCase().includes(q));
    return nameMatch || ingMatch;
  });

  const getStatusBadge = (status: string) => {
    switch (status.toLowerCase()) {
      case "verified":
        return { label: "Verified", bg: "var(--surface-green)", text: "var(--green)", border: "var(--border-green)" };
      case "partially_verified":
        return { label: "Partially Verified", bg: "var(--surface-blue)", text: "var(--blue)", border: "var(--blue-border)" };
      case "needs_confirmation":
        return { label: "Needs Confirmation", bg: "var(--surface-amber)", text: "var(--amber)", border: "var(--border-amber)" };
      case "unable_to_verify":
      default:
        return { label: "Unverified", bg: "var(--surface-alt)", text: "var(--text-secondary)", border: "var(--border)" };
    }
  };

  return (
    <div style={{ padding: "32px 24px", maxWidth: "1000px", margin: "0 auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "24px", flexWrap: "wrap", gap: "16px" }}>
        <div>
          <h1 style={{ fontSize: "28px", fontWeight: 700, color: "var(--text-primary)", marginBottom: "8px" }}>
            Scan History
          </h1>
          <p style={{ color: "var(--text-secondary)" }}>
            Review your previously scanned medicines, verification states, and clinical monographs.
          </p>
        </div>

        <Link
          href="/dashboard/scan"
          className="btn-primary"
          style={{
            padding: "10px 18px",
            fontSize: "14px",
            textDecoration: "none",
          }}
        >
          <IcoScan size={18} color="#ffffff" />
          <span>New Scan</span>
        </Link>
      </div>

      {/* Search Bar */}
      <div style={{ marginBottom: "24px" }}>
        <label htmlFor="history-search" className="sr-only">
          Search scan history by brand name or active ingredient
        </label>
        <input
          id="history-search"
          type="text"
          placeholder="Search by brand name or active ingredient (e.g. Dolo, Paracetamol, Metformin)..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          style={{
            width: "100%",
            padding: "12px 16px",
            borderRadius: "10px",
            border: "1px solid var(--border)",
            backgroundColor: "var(--input-bg)",
            fontSize: "15px",
            color: "var(--text-primary)",
          }}
        />
      </div>

      {!isOnline && (
        <div
          role="alert"
          style={{
            marginBottom: "20px",
            padding: "12px 16px",
            backgroundColor: "var(--surface-amber)",
            border: "1px solid var(--border-amber)",
            borderRadius: "10px",
            color: "var(--amber)",
            fontSize: "13.5px",
            fontWeight: 600,
          }}
        >
          You are offline. Reconnect to sync or delete scan records.
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          style={{
            marginBottom: "24px",
            padding: "16px 20px",
            backgroundColor: "var(--red-dim)",
            border: "1px solid var(--border-red)",
            borderRadius: "12px",
            color: "var(--red)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "12px",
          }}
        >
          <span><strong>Error:</strong> {errorMessage}</span>
          <button
            type="button"
            onClick={() => void fetchHistory()}
            style={{
              background: "none",
              border: "none",
              textDecoration: "underline",
              color: "inherit",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Retry
          </button>
        </div>
      )}

      {deleteError && (
        <div
          role="alert"
          style={{
            marginBottom: "24px",
            padding: "14px 18px",
            backgroundColor: "var(--red-dim)",
            border: "1px solid var(--border-red)",
            borderRadius: "12px",
            color: "var(--red)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "12px",
          }}
        >
          <span><strong>Delete Failed:</strong> {deleteError}</span>
          <button
            type="button"
            onClick={() => setDeleteError(null)}
            aria-label="Dismiss delete error"
            style={{
              background: "none",
              border: "none",
              textDecoration: "underline",
              color: "inherit",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* List Container */}
      <div
        style={{
          backgroundColor: "var(--card-bg)",
          border: "1px solid var(--border)",
          borderRadius: "16px",
          overflow: "hidden",
          boxShadow: "var(--shadow-sm)",
        }}
      >
        {isLoading ? (
          <div style={{ padding: "48px", textAlign: "center", color: "var(--text-secondary)" }}>
            <div
              style={{
                width: "32px",
                height: "32px",
                border: "3px solid var(--border)",
                borderTopColor: "var(--blue)",
                borderRadius: "50%",
                margin: "0 auto 16px",
                animation: "spin 0.8s linear infinite",
              }}
            />
            <p>Loading your scan history...</p>
          </div>
        ) : filteredScans.length === 0 ? (
          <div style={{ padding: "64px 24px", textAlign: "center" }}>
            <div
              style={{
                width: "64px",
                height: "64px",
                backgroundColor: "var(--surface-blue)",
                borderRadius: "50%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                margin: "0 auto 16px",
              }}
            >
              <IcoScan size={28} color="var(--blue)" />
            </div>
            <h3 style={{ fontSize: "18px", fontWeight: 600, color: "var(--text-primary)", marginBottom: "8px" }}>
              {searchQuery ? "No matching scans found" : "No medicine scans yet"}
            </h3>
            <p style={{ color: "var(--text-secondary)", maxWidth: "420px", margin: "0 auto 24px", fontSize: "14px", lineHeight: "1.5" }}>
              {searchQuery
                ? `No scanned medicines match "${searchQuery}". Try searching for another brand name or chemical salt.`
                : "Capture or upload packaging photos of any medicine strip or bottle to verify composition, contraindications, and active salts."}
            </p>
            {!searchQuery && (
              <Link href="/dashboard/scan" className="btn-primary" style={{ padding: "10px 20px", fontSize: "14px", textDecoration: "none" }}>
                Scan Your First Medicine
              </Link>
            )}
          </div>
        ) : (
          filteredScans.map((item, i) => {
            const badge = getStatusBadge(item.status);
            const dateStr = new Date(item.created_at).toLocaleDateString("en-IN", {
              month: "short",
              day: "numeric",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            });

            const isConfirming = confirmDeleteId === item.analysis_id;
            const isDeleting = deletingId === item.analysis_id;

            return (
              <div
                key={item.analysis_id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "12px",
                  flexWrap: "wrap",
                  padding: "18px 24px",
                  borderBottom: i !== filteredScans.length - 1 ? "1px solid var(--border)" : "none",
                  transition: "background-color 0.15s ease",
                }}
              >
                <Link
                  href={`/dashboard/results/${item.analysis_id}`}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "12px",
                    flexWrap: "wrap",
                    flex: "1 1 280px",
                    minWidth: 0,
                    textDecoration: "none",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "16px", minWidth: 0, flex: "1 1 240px" }}>
                    <div
                      style={{
                        width: "48px",
                        height: "48px",
                        backgroundColor: "var(--surface-blue)",
                        borderRadius: "10px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      <IcoScan size={22} color="var(--blue)" />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", marginBottom: "4px" }}>
                        <h4 style={{ fontWeight: 600, color: "var(--text-primary)", fontSize: "16px", margin: 0 }}>
                          {item.detected_name}
                        </h4>
                        <span
                          style={{
                            fontSize: "12px",
                            color: "var(--text-secondary)",
                            backgroundColor: "var(--surface-alt)",
                            padding: "2px 6px",
                            borderRadius: "4px",
                          }}
                        >
                          {item.dosage_form}
                        </span>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
                        <p style={{ fontSize: "13px", color: "var(--text-secondary)", margin: 0 }}>{dateStr}</p>
                        {item.active_ingredients.length > 0 && (
                          <span style={{ fontSize: "12px", color: "var(--blue)", fontWeight: 500 }}>
                            {item.active_ingredients.join(" + ")}
                          </span>
                        )}
                        {item.processing_time_ms > 0 && (
                          <span style={{ fontSize: "11px", color: "var(--text-muted)" }}>
                            • {(item.processing_time_ms / 1000).toFixed(1)}s
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                    <span
                      style={{
                        fontSize: "12px",
                        fontWeight: 600,
                        color: badge.text,
                        backgroundColor: badge.bg,
                        border: `1px solid ${badge.border}`,
                        padding: "4px 10px",
                        borderRadius: "6px",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {badge.label}
                    </span>
                    <IcoArrow size={16} color="var(--text-muted)" />
                  </div>
                </Link>

                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
                  {(() => {
                    const medLabel = buildDailyMedicationLabel(item.detected_name, item.active_ingredients);
                    const isPinned = isMedicationInDailyList(medLabel, dailyMeds);
                    return (
                      <button
                        type="button"
                        aria-pressed={isPinned}
                        aria-label={
                          isPinned
                            ? `Remove ${item.detected_name} from daily medications`
                            : `Add ${item.detected_name} to daily medications`
                        }
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          void handleToggleDailyMed(item);
                        }}
                        style={{
                          padding: "8px 12px",
                          minHeight: "44px",
                          minWidth: "44px",
                          fontSize: "12.5px",
                          fontWeight: 600,
                          borderRadius: "8px",
                          border: isPinned ? "1px solid var(--border-green)" : "1px solid var(--border)",
                          backgroundColor: isPinned ? "var(--surface-green)" : "transparent",
                          color: isPinned ? "var(--green)" : "var(--text-secondary)",
                          cursor: "pointer",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {isPinned ? "✓ Daily Med" : "+ Daily Med"}
                      </button>
                    );
                  })()}
                  {isConfirming ? (
                    <>
                      <button
                        type="button"
                        disabled={!isOnline || isDeleting}
                        aria-label={`Confirm delete scan for ${item.detected_name}`}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          void handleDeleteScan(item.analysis_id);
                        }}
                        style={{
                          padding: "8px 14px",
                          minHeight: "44px",
                          minWidth: "44px",
                          fontSize: "12.5px",
                          fontWeight: 600,
                          borderRadius: "8px",
                          border: "1px solid #dc2626",
                          backgroundColor: "#dc2626",
                          color: "#ffffff",
                          cursor: !isOnline || isDeleting ? "not-allowed" : "pointer",
                          opacity: !isOnline || isDeleting ? 0.6 : 1,
                        }}
                      >
                        {isDeleting ? "Deleting..." : "Confirm"}
                      </button>
                      <button
                        type="button"
                        disabled={isDeleting}
                        aria-label={`Cancel delete scan for ${item.detected_name}`}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setConfirmDeleteId(null);
                        }}
                        style={{
                          padding: "8px 14px",
                          minHeight: "44px",
                          minWidth: "44px",
                          fontSize: "12.5px",
                          fontWeight: 600,
                          borderRadius: "8px",
                          border: "1px solid var(--border)",
                          backgroundColor: "transparent",
                          color: "var(--text-secondary)",
                          cursor: isDeleting ? "not-allowed" : "pointer",
                        }}
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={!isOnline || deletingId !== null}
                      aria-label={`Delete scan for ${item.detected_name}`}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setDeleteError(null);
                        setConfirmDeleteId(item.analysis_id);
                      }}
                      style={{
                        padding: "8px 14px",
                        minHeight: "44px",
                        minWidth: "44px",
                        fontSize: "12.5px",
                        fontWeight: 600,
                        borderRadius: "8px",
                        border: "1px solid var(--border)",
                        backgroundColor: "transparent",
                        color: "var(--text-secondary)",
                        cursor: !isOnline || deletingId !== null ? "not-allowed" : "pointer",
                        opacity: !isOnline ? 0.5 : 1,
                      }}
                    >
                      Delete
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
