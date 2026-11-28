import React from "react";
import { IcoCheck, IcoShield } from "../Icons";

interface BadgeProps {
  status: "verified" | "medium" | "unverified";
  label?: string;
  className?: string;
}

export default function Badge({ status, label, className = "" }: BadgeProps) {
  const config = {
    verified: {
      bg: "var(--surface-green)",
      text: "var(--green)",
      border: "var(--border-green)",
      icon: <IcoCheck size={12} color="var(--green)" />,
      defaultLabel: "High Confidence",
    },
    medium: {
      bg: "var(--surface-blue)",
      text: "var(--blue)",
      border: "var(--blue-border)",
      icon: <IcoShield size={12} color="var(--blue)" />,
      defaultLabel: "Cross-Check Recommended",
    },
    unverified: {
      bg: "var(--surface-amber)",
      text: "var(--amber)",
      border: "var(--border-amber)",
      icon: (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
          <line x1="12" y1="9" x2="12" y2="13" />
          <line x1="12" y1="17" x2="12.01" y2="17" />
        </svg>
      ),
      defaultLabel: "Needs Verification",
    },
  };

  const style = config[status];

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold ${className}`}
      style={{
        backgroundColor: style.bg,
        color: style.text,
        border: `1px solid ${style.border}`,
      }}
    >
      {style.icon}
      {label || style.defaultLabel}
    </span>
  );
}
