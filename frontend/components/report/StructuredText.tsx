"use client";

import React from "react";

interface StructuredTextProps {
  text: string;
  color?: string;
}

function renderInlineBold(line: string): React.ReactNode[] {
  const parts = line.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

/**
 * Safely renders plain/markdown-like clinical text (headings, **bold**, and bullet/numbered lists)
 * into structured React blocks without raw HTML injection.
 */
export default function StructuredText({ text, color = "inherit" }: StructuredTextProps) {
  const lines = text.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];
  let isOrdered = false;

  const flushList = (keyPrefix: string) => {
    if (listItems.length === 0) return;
    const Tag = isOrdered ? "ol" : "ul";
    blocks.push(
      <Tag
        key={`${keyPrefix}-list`}
        style={{
          margin: "6px 0 10px",
          paddingLeft: "20px",
          display: "flex",
          flexDirection: "column",
          gap: "4px",
        }}
      >
        {listItems.map((item, idx) => (
          <li key={idx}>{renderInlineBold(item)}</li>
        ))}
      </Tag>
    );
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList(`b-${idx}`);
      return;
    }

    const headingMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      flushList(`h-${idx}`);
      blocks.push(
        <h4
          key={`h-${idx}`}
          style={{
            fontSize: "13.5px",
            fontWeight: 700,
            color: "var(--text-primary)",
            margin: "10px 0 4px",
          }}
        >
          {renderInlineBold(headingMatch[1])}
        </h4>
      );
      return;
    }

    const unorderedMatch = trimmed.match(/^(?:[-*•])\s+(.+)$/);
    if (unorderedMatch) {
      if (listItems.length > 0 && isOrdered) flushList(`uo-${idx}`);
      isOrdered = false;
      listItems.push(unorderedMatch[1]);
      return;
    }

    const orderedMatch = trimmed.match(/^\d+[.)]\s+(.+)$/);
    if (orderedMatch) {
      if (listItems.length > 0 && !isOrdered) flushList(`o-${idx}`);
      isOrdered = true;
      listItems.push(orderedMatch[1]);
      return;
    }

    flushList(`p-${idx}`);
    blocks.push(
      <p key={`p-${idx}`} style={{ margin: "0 0 8px", lineHeight: 1.6 }}>
        {renderInlineBold(trimmed)}
      </p>
    );
  });

  flushList("end");

  return <div style={{ color }}>{blocks}</div>;
}
