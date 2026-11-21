"use client";

import React, { useState, useRef, useEffect } from "react";
import { streamChat, ChatStreamPayload, queryClinicalAgent, ToolCallTrace } from "@/lib/api";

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
  // Mode toggle: 'streaming' (Week 2) vs 'tools' (Week 3)
  const [activeMode, setActiveMode] = useState<"streaming" | "tools">("tools");

  const [question, setQuestion] = useState("");
  const [streamedAnswer, setStreamedAnswer] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [isLoadingTools, setIsLoadingTools] = useState(false);
  const [toolTraces, setToolTraces] = useState<ToolCallTrace[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [answeredQuestion, setAnsweredQuestion] = useState<string | null>(null);
  const [modelLabel, setModelLabel] = useState<string>("");
  const abortControllerRef = useRef<AbortController | null>(null);
  const answerRef = useRef<HTMLDivElement | null>(null);

  // Suggested prompts per mode
  const streamingPrompts = [
    "Can I take this medication with food or milk?",
    "What should I do if I miss a scheduled dose?",
    "What are the most common mild vs severe side effects?",
    "Are there any activities I should avoid while on this?",
  ];

  const toolPrompts = [
    `Can I take ${productName || "Dolo 650"} with Combiflam?`,
    "Can I combine Aspirin and Ibuprofen?",
    "What active ingredients are in Zerodol-SP?",
    "Does this medicine have boxed warnings for liver disease?",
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
    if (!activeQuery || isStreaming || isLoadingTools) return;

    setError(null);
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

    if (activeMode === "tools") {
      // ─── WEEK 3: Function Calling / Tool Use Execution ─────────────────────────
      setIsLoadingTools(true);
      setStreamedAnswer("");
      setToolTraces([]);
      setModelLabel("");

      try {
        const { data, error: apiErr } = await queryClinicalAgent({
          user_query: activeQuery,
          current_product: productName || undefined,
          user_allergies: userAllergies,
          user_conditions: userConditions,
          gemini_api_key: userKey,
        });

        if (apiErr) {
          setError(apiErr.message);
        } else if (data) {
          setStreamedAnswer(data.answer);
          setToolTraces(data.tool_calls || []);
          setModelLabel(data.model_used);
        }
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "Tool agent execution failed.");
      } finally {
        setIsLoadingTools(false);
      }
    } else {
      // ─── WEEK 2: Streaming Responses via Server-Sent Events (SSE) ─────────────
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setStreamedAnswer("");
      setToolTraces([]);
      setIsStreaming(true);
      setModelLabel("Gemini SSE Streaming Token Pipeline");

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
    }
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
      {/* Header & Mode Switcher */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "16px", flexWrap: "wrap", gap: "12px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <div
            style={{
              width: "38px",
              height: "38px",
              borderRadius: "10px",
              background: activeMode === "tools"
                ? "linear-gradient(135deg, #0d9488 0%, #2563eb 100%)"
                : "linear-gradient(135deg, #4f46e5 0%, #06b6d4 100%)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "white",
            }}
          >
            {activeMode === "tools" ? (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
              </svg>
            ) : (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" />
              </svg>
            )}
          </div>
          <div>
            <h3 style={{ fontSize: "17px", fontWeight: 700, color: "#1e293b", margin: 0 }}>
              {activeMode === "tools" ? "Autonomous Clinical Tool Agent" : "Live Clinical AI Consultant"}
            </h3>
            <p style={{ fontSize: "12px", color: "#64748b", margin: 0 }}>
              {activeMode === "tools"
                ? "Week 3 · Dynamic Function Calling (Database search, drug interactions & monographs)"
                : "Week 2 · Server-Sent Events (SSE) streaming answers word-by-word"}
            </p>
          </div>
        </div>

        {/* Mode Selector Tabs */}
        <div style={{ display: "flex", backgroundColor: "#f1f5f9", padding: "3px", borderRadius: "10px", border: "1px solid #e2e8f0" }}>
          <button
            type="button"
            onClick={() => setActiveMode("tools")}
            style={{
              padding: "6px 12px",
              borderRadius: "8px",
              border: "none",
              fontSize: "12px",
              fontWeight: 600,
              cursor: "pointer",
              backgroundColor: activeMode === "tools" ? "white" : "transparent",
              color: activeMode === "tools" ? "#0f766e" : "#64748b",
              boxShadow: activeMode === "tools" ? "0 1px 3px rgba(0,0,0,0.1)" : "none",
              transition: "all 0.15s ease",
            }}
          >
            🔧 Tool Calling (W3)
          </button>
          <button
            type="button"
            onClick={() => setActiveMode("streaming")}
            style={{
              padding: "6px 12px",
              borderRadius: "8px",
              border: "none",
              fontSize: "12px",
              fontWeight: 600,
              cursor: "pointer",
              backgroundColor: activeMode === "streaming" ? "white" : "transparent",
              color: activeMode === "streaming" ? "#4f46e5" : "#64748b",
              boxShadow: activeMode === "streaming" ? "0 1px 3px rgba(0,0,0,0.1)" : "none",
              transition: "all 0.15s ease",
            }}
          >
            ⚡ Streaming SSE (W2)
          </button>
        </div>
      </div>

      {/* Suggested Quick Inquiries */}
      <div style={{ marginBottom: "16px" }}>
        <p style={{ fontSize: "12px", color: "#94a3b8", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: "8px" }}>
          {activeMode === "tools" ? "Test Autonomous Database Function Calls:" : "Suggested Inquiries:"}
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
          {(activeMode === "tools" ? toolPrompts : streamingPrompts).map((p, idx) => (
            <button
              key={idx}
              type="button"
              disabled={isStreaming || isLoadingTools}
              onClick={() => handleAsk(p)}
              style={{
                fontSize: "12px",
                padding: "6px 12px",
                borderRadius: "20px",
                border: "1px solid #e2e8f0",
                backgroundColor: "#f8fafc",
                color: "#334155",
                cursor: (isStreaming || isLoadingTools) ? "not-allowed" : "pointer",
                transition: "all 0.15s ease",
              }}
              className="hover:border-teal-400 hover:bg-teal-50"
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
          disabled={isStreaming || isLoadingTools}
          placeholder={
            activeMode === "tools"
              ? `e.g. Can I take ${productName || "this medicine"} with Combiflam?`
              : `Ask anything about ${productName || "this medicine"}...`
          }
          style={{
            flex: 1,
            padding: "10px 14px",
            fontSize: "14px",
            borderRadius: "10px",
            border: "1px solid #cbd5e1",
            outline: "none",
            backgroundColor: (isStreaming || isLoadingTools) ? "#f1f5f9" : "white",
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
            disabled={!question.trim() || isLoadingTools}
            style={{
              padding: "10px 22px",
              backgroundColor: activeMode === "tools"
                ? (question.trim() && !isLoadingTools ? "#0d9488" : "#94a3b8")
                : (question.trim() && !isLoadingTools ? "#4f46e5" : "#94a3b8"),
              color: "white",
              borderRadius: "10px",
              border: "none",
              fontWeight: 600,
              fontSize: "14px",
              cursor: (question.trim() && !isLoadingTools) ? "pointer" : "not-allowed",
              transition: "background-color 0.2s",
            }}
          >
            {isLoadingTools ? "Calling Tools..." : "Ask Agent"}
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
          <strong>Error:</strong> {error}
        </div>
      )}

      {/* Loading Tool Calling Indicator */}
      {isLoadingTools && (
        <div
          style={{
            backgroundColor: "#f0fdfa",
            border: "1px solid #99f6e4",
            borderRadius: "12px",
            padding: "16px",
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
              border: "3px solid #0d9488",
              borderTopColor: "transparent",
              borderRadius: "50%",
              animation: "spin 1s linear infinite",
            }}
          />
          <div>
            <div style={{ fontSize: "13px", fontWeight: 600, color: "#0f766e" }}>
              Executing Autonomous Database Tools...
            </div>
            <div style={{ fontSize: "12px", color: "#115e59" }}>
              Dispatched <code>search_medicine_database</code> and <code>check_drug_interaction</code>
            </div>
          </div>
        </div>
      )}

      {/* Tool Call Traces Badges (Week 3 Viva Artifact) */}
      {toolTraces.length > 0 && (
        <div style={{ marginBottom: "16px" }}>
          <div style={{ fontSize: "11px", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.5px", color: "#0f766e", marginBottom: "8px" }}>
            Autonomous Database Tools Executed ({toolTraces.length}):
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {toolTraces.map((trace, idx) => (
              <div
                key={idx}
                style={{
                  backgroundColor: "#f0fdfa",
                  border: "1px solid #ccfbf1",
                  borderRadius: "8px",
                  padding: "10px 14px",
                  fontSize: "12px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 600, color: "#0f766e", marginBottom: "4px" }}>
                  <span style={{ fontSize: "14px" }}>🔧</span>
                  <span>Tool Invoked: <code>{trace.tool_name}({JSON.stringify(trace.tool_args).replace(/[{}"]/g, "")})</code></span>
                </div>
                <div style={{ color: "#334155", fontSize: "12px", paddingLeft: "24px" }}>
                  ↳ <strong>Output:</strong>{" "}
                  {trace.tool_result.risk_type ? (
                    <span style={{ color: trace.tool_result.severity === "HIGH" ? "#b91c1c" : "#0d9488", fontWeight: 600 }}>
                      [{String(trace.tool_result.risk_type)}] {String(trace.tool_result.clinical_warning || JSON.stringify(trace.tool_result))}
                    </span>
                  ) : (
                    <span>{JSON.stringify(trace.tool_result)}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Answer Output Display */}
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
            maxHeight: "380px",
            overflowY: "auto",
            position: "relative",
          }}
        >
          {answeredQuestion && (
            <div style={{ fontWeight: 600, color: activeMode === "tools" ? "#0f766e" : "#4f46e5", marginBottom: "8px", fontSize: "13px" }}>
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
            <span>{modelLabel || "MedLens Clinical Intelligence"}</span>
            <span>{isStreaming ? "Streaming..." : "Execution complete"}</span>
          </div>
        </div>
      )}
    </div>
  );
}
