"use client";

import React, { useState, useRef, useEffect } from "react";
import StructuredText from "./StructuredText";
import {
  streamChat,
  ChatStreamPayload,
  queryClinicalAgent,
  queryRAG,
  RetrievedChunk,
  getStoredGeminiApiKey,
  setStoredGeminiApiKey,
} from "@/lib/api";
import { detectAutoPipeline } from "@/lib/consultantRouting";

interface AIStreamingConsultantProps {
  productName: string;
  activeIngredients: string[];
  dosages: string[];
  userAllergies?: string[];
  userConditions?: string[];
}

interface SourceRef {
  title: string;
  detail: string;
  snippet?: string;
}

type ConsultantMode = "auto" | "tools" | "rag" | "stream";

export default function AIStreamingConsultant({
  productName,
  activeIngredients,
  dosages,
  userAllergies = [],
  userConditions = [],
}: AIStreamingConsultantProps) {
  const [mode, setMode] = useState<ConsultantMode>("auto");
  const [question, setQuestion] = useState("");
  const [answerText, setAnswerText] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [sources, setSources] = useState<SourceRef[]>([]);
  const [showSources, setShowSources] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [answeredQuestion, setAnsweredQuestion] = useState<string | null>(null);
  const [hasKey, setHasKey] = useState(false);
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [inlineKey, setInlineKey] = useState("");
  const abortControllerRef = useRef<AbortController | null>(null);
  const answerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setHasKey(Boolean(getStoredGeminiApiKey()));
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const handleSaveInlineKey = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inlineKey.trim()) return;
    setStoredGeminiApiKey(inlineKey.trim());
    setHasKey(true);
    setInlineKey("");
    setShowKeyInput(false);
  };

  const suggestedPrompts = [
    "Can I take this medicine with food or milk?",
    "What should I do if I miss a dose?",
    `Does ${productName || "this medicine"} interact with common painkillers?`,
    "What side effects require calling a doctor?",
  ];

  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  const handleAsk = async (queryText?: string) => {
    const activeQuery = (queryText ?? question).trim();
    if (!activeQuery || isStreaming || isLoading) return;

    setError(null);
    setAnsweredQuestion(activeQuery);
    setSources([]);
    setShowSources(false);
    if (!queryText) setQuestion("");

    let userKey: string | undefined = undefined;
    try {
      const stored = getStoredGeminiApiKey();
      if (stored) userKey = stored;
    } catch {
      // Ignore storage restrictions
    }

    const targetPipeline = mode === "auto" ? detectAutoPipeline(activeQuery) : mode;

    if (targetPipeline === "tools") {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setIsLoading(true);
      setAnswerText("");
      try {
        const { data, error: apiErr } = await queryClinicalAgent({
          user_query: activeQuery,
          current_product: productName || undefined,
          user_allergies: userAllergies,
          user_conditions: userConditions,
          gemini_api_key: userKey,
        }, controller.signal);

        if (controller.signal.aborted) return;
        if (apiErr) {
          if (apiErr.error_code !== "ERR_ABORTED") setError(apiErr.message);
        } else if (data) {
          setAnswerText(data.answer);
          const refs: SourceRef[] = (data.tool_calls || [])
            .filter((t) => t.tool_result?.clinical_warning || t.tool_result?.risk_type)
            .map((t) => ({
              title: String(t.tool_result.risk_type || "Clinical Interaction Check"),
              detail: String(t.tool_result.clinical_warning || "Checked against interaction database"),
            }));
          setSources(refs);
        }
      } catch (err: unknown) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : "Could not complete your question right now.");
        }
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
      return;
    }

    if (targetPipeline === "rag") {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setIsLoading(true);
      setAnswerText("");
      try {
        const { data, error: apiErr } = await queryRAG({
          query: activeQuery,
          top_k: 3,
          gemini_api_key: userKey,
        }, controller.signal);

        if (controller.signal.aborted) return;
        if (apiErr) {
          if (apiErr.error_code !== "ERR_ABORTED") setError(apiErr.message);
        } else if (data) {
          setAnswerText(data.answer);
          const refs: SourceRef[] = (data.retrieved_chunks || []).map((c: RetrievedChunk) => ({
            title: `${c.source_name} (${c.jurisdiction})`,
            detail: `${c.medicine_name} • ${c.section}`,
            snippet: c.text,
          }));
          setSources(refs);
        }
      } catch (err: unknown) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : "Could not retrieve monograph details.");
        }
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
      return;
    }

    // Default: real-time SSE streaming answer
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setAnswerText("");
    setIsStreaming(true);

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
        setAnswerText((prev) => prev + chunk);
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
        backgroundColor: "var(--card-bg)",
        borderRadius: "16px",
        border: "1px solid var(--border)",
        padding: "24px",
        marginBottom: "28px",
        boxShadow: "var(--shadow-sm)",
      }}
      className="print-hide"
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "12px", marginBottom: "16px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <div
            style={{
              width: "38px",
              height: "38px",
              borderRadius: "10px",
              backgroundColor: "var(--blue-dim)",
              border: "1px solid var(--blue-border)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "var(--blue)",
              flexShrink: 0,
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
            </svg>
          </div>
          <div>
            <h2 style={{ fontSize: "18px", fontWeight: 700, color: "var(--text-primary)", margin: 0 }}>
              Ask About This Medicine
            </h2>
            <p style={{ fontSize: "13px", color: "var(--text-secondary)", margin: 0 }}>
              Get plain-language answers grounded in verified monographs and your saved health profile.
            </p>
          </div>
        </div>

        <div
          role="group"
          aria-label="Answer lookup mode"
          style={{
            display: "inline-flex",
            gap: "4px",
            backgroundColor: "var(--surface-alt)",
            padding: "4px",
            borderRadius: "10px",
            border: "1px solid var(--border)",
            flexWrap: "wrap",
          }}
        >
          {(
            [
              { id: "auto", label: "Smart Auto" },
              { id: "stream", label: "Quick Chat" },
              { id: "tools", label: "Interactions" },
              { id: "rag", label: "Monographs" },
            ] as { id: ConsultantMode; label: string }[]
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              aria-pressed={mode === opt.id}
              onClick={() => setMode(opt.id)}
              style={{
                padding: "4px 10px",
                borderRadius: "7px",
                border: "none",
                fontSize: "11.5px",
                fontWeight: 600,
                cursor: "pointer",
                backgroundColor: mode === opt.id ? "var(--card-bg)" : "transparent",
                color: mode === opt.id ? "var(--blue)" : "var(--text-secondary)",
                boxShadow: mode === opt.id ? "var(--shadow-sm)" : "none",
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Optional BYOK Gemini Notice */}
      <div
        style={{
          marginBottom: "14px",
          padding: "10px 14px",
          borderRadius: "10px",
          backgroundColor: hasKey ? "var(--surface-green)" : "var(--surface-alt)",
          border: `1px solid ${hasKey ? "var(--border-green)" : "var(--border)"}`,
          fontSize: "12.5px",
          color: hasKey ? "var(--green)" : "var(--text-secondary)",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "8px",
        }}
      >
        {hasKey ? (
          <span>✓ <strong>Gemini AI Key Active</strong> — tailored answers enabled (stored in this browser session only).</span>
        ) : (
          <>
            <span>
              <strong>Standard Monograph Mode:</strong> Answers use fixed monograph &amp; interaction templates. Add a free Gemini API key for custom question-specific answers.
            </span>
            {!showKeyInput ? (
              <button
                type="button"
                onClick={() => setShowKeyInput(true)}
                style={{
                  backgroundColor: "var(--card-bg)",
                  color: "var(--blue)",
                  border: "1px solid var(--blue-border)",
                  borderRadius: "6px",
                  padding: "4px 10px",
                  fontSize: "12px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                + Add Gemini Key
              </button>
            ) : (
              <form onSubmit={handleSaveInlineKey} style={{ display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap" }}>
                <input
                  type="password"
                  value={inlineKey}
                  onChange={(e) => setInlineKey(e.target.value)}
                  placeholder="Paste AIzaSy... key"
                  aria-label="Gemini API key"
                  style={{
                    padding: "5px 10px",
                    borderRadius: "6px",
                    border: "1px solid var(--border)",
                    fontSize: "12px",
                    backgroundColor: "var(--card-bg)",
                    color: "var(--text-primary)",
                  }}
                />
                <button
                  type="submit"
                  className="btn-primary"
                  style={{ padding: "5px 12px", fontSize: "12px", minHeight: "30px" }}
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setShowKeyInput(false)}
                  style={{ background: "none", border: "none", fontSize: "12px", color: "var(--text-muted)", cursor: "pointer" }}
                >
                  Cancel
                </button>
              </form>
            )}
          </>
        )}
      </div>

      {/* Suggested Questions */}
      <div style={{ marginBottom: "16px" }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
          {suggestedPrompts.map((promptText, idx) => (
            <button
              key={idx}
              type="button"
              disabled={isStreaming || isLoading}
              onClick={() => void handleAsk(promptText)}
              style={{
                fontSize: "12.5px",
                padding: "6px 12px",
                borderRadius: "20px",
                border: "1px solid var(--border)",
                backgroundColor: "var(--surface)",
                color: "var(--text-primary)",
                cursor: isStreaming || isLoading ? "not-allowed" : "pointer",
              }}
            >
              {promptText}
            </button>
          ))}
        </div>
      </div>

      {/* Input Field */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleAsk();
        }}
        style={{ display: "flex", gap: "10px", flexWrap: "wrap", marginBottom: "16px" }}
      >
        <label htmlFor="ask-medicine-input" className="sr-only">
          Ask a question about {productName || "this medicine"}
        </label>
        <input
          id="ask-medicine-input"
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          disabled={isStreaming || isLoading}
          placeholder={`Ask a question about ${productName || "this medicine"}...`}
          style={{
            flex: "1 1 240px",
            padding: "11px 14px",
            fontSize: "14px",
            borderRadius: "10px",
            border: "1px solid var(--border)",
            backgroundColor: "var(--input-bg)",
            color: "var(--text-primary)",
          }}
        />

        {isStreaming ? (
          <button
            type="button"
            onClick={handleStop}
            style={{
              padding: "11px 18px",
              backgroundColor: "var(--red)",
              color: "#ffffff",
              borderRadius: "10px",
              border: "none",
              fontWeight: 600,
              fontSize: "13.5px",
              cursor: "pointer",
            }}
          >
            Stop
          </button>
        ) : (
          <button
            type="submit"
            disabled={!question.trim() || isLoading}
            className="btn-primary"
            style={{
              padding: "11px 22px",
              fontSize: "14px",
              opacity: !question.trim() || isLoading ? 0.55 : 1,
              cursor: !question.trim() || isLoading ? "not-allowed" : "pointer",
            }}
          >
            {isLoading ? "Checking..." : "Ask"}
          </button>
        )}
      </form>

      {/* Error */}
      {error && (
        <div
          role="alert"
          style={{
            backgroundColor: "var(--red-dim)",
            border: "1px solid var(--border-red)",
            borderRadius: "10px",
            padding: "12px 16px",
            color: "var(--red)",
            fontSize: "13px",
            marginBottom: "16px",
          }}
        >
          <strong>Unable to answer:</strong> {error}
        </div>
      )}

      {/* Loading */}
      {isLoading && (
        <div
          style={{
            backgroundColor: "var(--surface-blue)",
            border: "1px solid var(--blue-border)",
            borderRadius: "12px",
            padding: "14px 16px",
            marginBottom: "16px",
            display: "flex",
            alignItems: "center",
            gap: "12px",
          }}
        >
          <div
            style={{
              width: "18px",
              height: "18px",
              border: "3px solid var(--blue)",
              borderTopColor: "transparent",
              borderRadius: "50%",
              animation: "spin 1s linear infinite",
            }}
          />
          <span style={{ fontSize: "13.5px", fontWeight: 600, color: "var(--blue)" }}>
            Checking pharmacology references and safety interactions...
          </span>
        </div>
      )}

      {/* Answer */}
      {(answerText || isStreaming) && (
        <div
          ref={answerRef}
          style={{
            backgroundColor: "var(--surface)",
            borderRadius: "12px",
            border: "1px solid var(--border)",
            padding: "18px 20px",
            fontSize: "14px",
            lineHeight: "1.65",
            color: "var(--text-primary)",
            maxHeight: "420px",
            overflowY: "auto",
          }}
        >
          {answeredQuestion && (
            <div style={{ fontWeight: 600, color: "var(--blue)", marginBottom: "8px", fontSize: "13.5px" }}>
              {answeredQuestion}
            </div>
          )}

          <div>
            <StructuredText text={answerText} />
            {isStreaming && (
              <span
                aria-hidden="true"
                style={{
                  display: "inline-block",
                  width: "8px",
                  height: "15px",
                  backgroundColor: "var(--blue)",
                  marginLeft: "4px",
                  animation: "pulse 1s infinite",
                  verticalAlign: "middle",
                }}
              />
            )}
          </div>

          {sources.length > 0 && (
            <div style={{ marginTop: "14px", paddingTop: "12px", borderTop: "1px solid var(--border)" }}>
              <button
                type="button"
                onClick={() => setShowSources((prev) => !prev)}
                style={{
                  background: "none",
                  border: "none",
                  padding: 0,
                  fontSize: "12.5px",
                  fontWeight: 600,
                  color: "var(--blue)",
                  cursor: "pointer",
                }}
              >
                {showSources ? "Hide clinical sources ▲" : `View ${sources.length} checked clinical source${sources.length > 1 ? "s" : ""} ▼`}
              </button>

              {showSources && (
                <div style={{ marginTop: "10px", display: "flex", flexDirection: "column", gap: "8px" }}>
                  {sources.map((src, idx) => (
                    <div
                      key={idx}
                      style={{
                        backgroundColor: "var(--card-bg)",
                        border: "1px solid var(--border)",
                        borderRadius: "8px",
                        padding: "10px 12px",
                        fontSize: "12px",
                      }}
                    >
                      <div style={{ fontWeight: 600, color: "var(--text-primary)" }}>{src.title}</div>
                      <div style={{ color: "var(--text-secondary)", marginTop: "2px" }}>{src.detail}</div>
                      {src.snippet && (
                        <div style={{ color: "var(--text-muted)", fontStyle: "italic", marginTop: "4px" }}>
                          &ldquo;{src.snippet}&rdquo;
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
