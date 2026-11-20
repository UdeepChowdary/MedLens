"use client";

import React, { useState, useRef, useEffect } from "react";
import { streamChat, ChatStreamPayload } from "@/lib/api";

interface AIStreamingConsultantProps {
  productName: string;
  activeIngredients: string[];
  dosages: string[];
  userAllergies?: string[];
  userConditions?: string[];
}

export default function AIStreamingConsultant({
  productName,
  activeIngredients,
  dosages,
  userAllergies = [],
  userConditions = [],
}: AIStreamingConsultantProps) {
  const [question, setQuestion] = useState("");
  const [streamedAnswer, setStreamedAnswer] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [answeredQuestion, setAnsweredQuestion] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const answerRef = useRef<HTMLDivElement | null>(null);

  // Suggested quick inquiry prompts
  const samplePrompts = [
    "Can I take this medication with food or milk?",
    "What should I do if I miss a scheduled dose?",
    "What are the most common mild vs severe side effects?",
    "Are there any activities I should avoid while on this?",
  ];

  // Cleanup active stream on unmount
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  const handleAsk = async (queryText?: string) => {
    const activeQuery = (queryText ?? question).trim();
    if (!activeQuery || isStreaming) return;

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setError(null);
    setStreamedAnswer("");
    setIsStreaming(true);
    setAnsweredQuestion(activeQuery);
    if (!queryText) setQuestion("");

    // Read stored BYOK Gemini API key if user configured one
    let userKey: string | undefined = undefined;
    try {
      const stored = localStorage.getItem("medlens_gemini_api_key");
      if (stored) userKey = stored;
    } catch {
      // Ignore localStorage access restrictions
    }

    const payload: ChatStreamPayload = {
      product_name: productName || "Medication",
      active_ingredients: activeIngredients,
      dosages: dosages,
      user_question: activeQuery,
      user_allergies: userAllergies,
      user_conditions: userConditions,
      gemini_api_key: userKey,
    };

    await streamChat(
      payload,
      (chunk) => {
        setStreamedAnswer((prev) => prev + chunk);
        if (answerRef.current) {
          answerRef.current.scrollTop = answerRef.current.scrollHeight;
        }
      },
      () => {
        setIsStreaming(false);
      },
      (err) => {
        setError(err);
        setIsStreaming(false);
      },
      controller.signal
    );
  };

  const handleStop = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      setIsStreaming(false);
    }
  };

  return (
    <div
      style={{
        backgroundColor: "white",
        borderRadius: "16px",
        border: "1px solid #e2e8f0",
        padding: "24px",
        marginBottom: "32px",
        boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.05)",
      }}
      className="print-hide"
    >
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "16px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <div
            style={{
              width: "36px",
              height: "36px",
              borderRadius: "10px",
              background: "linear-gradient(135deg, #4f46e5 0%, #06b6d4 100%)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "white",
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" />
            </svg>
          </div>
          <div>
            <h3 style={{ fontSize: "17px", fontWeight: 700, color: "#1e293b", margin: 0 }}>
              Live Clinical AI Consultant
            </h3>
            <p style={{ fontSize: "12px", color: "#64748b", margin: 0 }}>
              Real-time Server-Sent Events (SSE) streaming answers word-by-word
            </p>
          </div>
        </div>

        <span
          style={{
            fontSize: "11px",
            fontWeight: 600,
            color: "#4f46e5",
            backgroundColor: "#eef2ff",
            padding: "4px 10px",
            borderRadius: "20px",
            border: "1px solid #c7d2fe",
          }}
        >
          Week 2 · Streaming AI
        </span>
      </div>

      {/* Suggested Quick Inquiries */}
      <div style={{ marginBottom: "16px" }}>
        <p style={{ fontSize: "12px", color: "#94a3b8", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: "8px" }}>
          Suggested Inquiries:
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
          {samplePrompts.map((p, idx) => (
            <button
              key={idx}
              type="button"
              disabled={isStreaming}
              onClick={() => handleAsk(p)}
              style={{
                fontSize: "12px",
                padding: "6px 12px",
                borderRadius: "20px",
                border: "1px solid #e2e8f0",
                backgroundColor: "#f8fafc",
                color: "#334155",
                cursor: isStreaming ? "not-allowed" : "pointer",
                transition: "all 0.15s ease",
              }}
              className="hover:border-indigo-400 hover:bg-indigo-50"
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {/* Input Field + Actions */}
      <div style={{ display: "flex", gap: "10px", marginBottom: "16px" }}>
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              handleAsk();
            }
          }}
          disabled={isStreaming}
          placeholder={`Ask anything about ${productName || "this medicine"}...`}
          style={{
            flex: 1,
            padding: "10px 14px",
            fontSize: "14px",
            borderRadius: "10px",
            border: "1px solid #cbd5e1",
            outline: "none",
            backgroundColor: isStreaming ? "#f1f5f9" : "white",
          }}
        />

        {isStreaming ? (
          <button
            type="button"
            onClick={handleStop}
            style={{
              padding: "10px 18px",
              backgroundColor: "#ef4444",
              color: "white",
              borderRadius: "10px",
              border: "none",
              fontWeight: 600,
              fontSize: "13px",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "6px",
            }}
          >
            <span style={{ width: "8px", height: "8px", borderRadius: "2px", backgroundColor: "white" }}></span>
            Stop
          </button>
        ) : (
          <button
            type="button"
            onClick={() => handleAsk()}
            disabled={!question.trim()}
            style={{
              padding: "10px 20px",
              backgroundColor: question.trim() ? "#4f46e5" : "#94a3b8",
              color: "white",
              borderRadius: "10px",
              border: "none",
              fontWeight: 600,
              fontSize: "14px",
              cursor: question.trim() ? "pointer" : "not-allowed",
              transition: "background-color 0.2s",
            }}
          >
            Ask
          </button>
        )}
      </div>

      {/* Error Banner */}
      {error && (
        <div
          style={{
            backgroundColor: "#fef2f2",
            border: "1px solid #fecaca",
            borderRadius: "10px",
            padding: "12px 16px",
            color: "#991b1b",
            fontSize: "13px",
            marginBottom: "16px",
          }}
        >
          <strong>Streaming Error:</strong> {error}
        </div>
      )}

      {/* Streamed Output Display */}
      {(streamedAnswer || isStreaming) && (
        <div
          ref={answerRef}
          style={{
            backgroundColor: "#f8fafc",
            borderRadius: "12px",
            border: "1px solid #e2e8f0",
            padding: "18px 20px",
            fontSize: "14px",
            lineHeight: "1.65",
            color: "#1e293b",
            maxHeight: "350px",
            overflowY: "auto",
            position: "relative",
          }}
        >
          {answeredQuestion && (
            <div style={{ fontWeight: 600, color: "#4f46e5", marginBottom: "8px", fontSize: "13px" }}>
              Q: &ldquo;{answeredQuestion}&rdquo;
            </div>
          )}

          <div style={{ whiteSpace: "pre-wrap" }}>
            {streamedAnswer}
            {isStreaming && (
              <span
                style={{
                  display: "inline-block",
                  width: "8px",
                  height: "15px",
                  backgroundColor: "#4f46e5",
                  marginLeft: "4px",
                  animation: "pulse 1s infinite",
                  verticalAlign: "middle",
                }}
              />
            )}
          </div>

          <div
            style={{
              marginTop: "12px",
              paddingTop: "8px",
              borderTop: "1px solid #e2e8f0",
              fontSize: "11px",
              color: "#94a3b8",
              display: "flex",
              justifyContent: "space-between",
            }}
          >
            <span>MedLens Clinical Verification AI</span>
            <span>{isStreaming ? "Streaming response..." : "Response complete"}</span>
          </div>
        </div>
      )}
    </div>
  );
}
