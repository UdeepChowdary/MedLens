"use client";

import React, { useState } from "react";

interface ExcipientCollapseProps {
  ingredients: { name: string; purpose: string }[];
}

export default function ExcipientCollapse({ ingredients }: ExcipientCollapseProps) {
  const [isOpen, setIsOpen] = useState(false);

  if (!ingredients || ingredients.length === 0) return null;

  return (
    <div
      style={{
        backgroundColor: "var(--card-bg)",
        borderRadius: "14px",
        border: "1px solid var(--border)",
        overflow: "hidden",
      }}
    >
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        style={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "16px 20px",
          backgroundColor: "var(--surface)",
          border: "none",
          cursor: "pointer",
          textAlign: "left",
        }}
        aria-expanded={isOpen}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <span style={{ fontWeight: 600, color: "var(--text-primary)", fontSize: "15px" }}>
            Inactive Ingredients (Excipients)
          </span>
          <span
            style={{
              backgroundColor: "var(--surface-alt)",
              color: "var(--text-secondary)",
              border: "1px solid var(--border)",
              padding: "2px 8px",
              borderRadius: "6px",
              fontSize: "12px",
              fontWeight: 700,
            }}
          >
            {ingredients.length}
          </span>
        </div>
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="var(--text-secondary)"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          style={{ transform: isOpen ? "rotate(180deg)" : "rotate(0deg)", transition: "transform 0.25s ease" }}
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      {isOpen && (
        <div style={{ padding: "18px 20px", borderTop: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: "12px" }}>
          <p style={{ fontSize: "12.5px", color: "var(--text-secondary)", margin: "0 0 8px 0", lineHeight: 1.5 }}>
            Inactive ingredients (excipients) support tablet coating, stability, and absorption without having direct therapeutic effects.
          </p>
          <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: "10px" }}>
            {ingredients.map((ing, idx) => (
              <li
                key={idx}
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "12px",
                  fontSize: "14px",
                  paddingBottom: "10px",
                  borderBottom: idx === ingredients.length - 1 ? "none" : "1px solid var(--border)",
                }}
              >
                <span style={{ fontWeight: 600, color: "var(--text-primary)", minWidth: "160px" }}>{ing.name}</span>
                <span style={{ color: "var(--text-secondary)", flex: "1 1 220px" }}>{ing.purpose}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
