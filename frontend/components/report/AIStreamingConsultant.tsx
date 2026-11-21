"use client";

import React, { useState, useRef, useEffect } from "react";
import {
  streamChat,
  ChatStreamPayload,
  queryClinicalAgent,
  ToolCallTrace,
  queryRAG,
  RetrievedChunk,
} from "@/lib/api";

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
  // Mode toggle: 'tools' (Week 3) vs 'rag' (Week 4) vs 'streaming' (Week 2)
  const [activeMode, setActiveMode] = useState<"tools" | "rag" | "streaming">("rag");

  const [question, setQuestion] = useState("");
  const [streamedAnswer, setStreamedAnswer] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [toolTraces, setToolTraces] = useState<ToolCallTrace[]>([]);
  const [retrievedChunks, setRetrievedChunks] = useState<RetrievedChunk[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [answeredQuestion, setAnsweredQuestion] = useState<string | null>(null);
  const [modelLabel, setModelLabel] = useState<string>("");
  const abortControllerRef = useRef<AbortController | null>(null);
  const answerRef = useRef<HTMLDivElement | null>(null);

  // Suggested prompts per mode
  const ragPrompts = [
    `What are the boxed warnings and liver toxicity risks for ${productName || "Paracetamol"}?`,
    "How does Pantoprazole sodium inhibit gastric acid secretion?",
    "What are the gastrointestinal and third-trimester pregnancy risks of Ibuprofen?",
    "Explain the synergistic mechanism of Amoxicillin and Clavulanic Acid.",
  ];

  const toolPrompts = [
    `Can I take ${productName || "Dolo 650"} with Combiflam?`,
    "Can I combine Aspirin and Ibuprofen?",
    "What active ingredients are in Zerodol-SP?",
    "Does this medicine have boxed warnings for liver disease?",
  ];

  const streamingPrompts = [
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
    if (!activeQuery || isStreaming || isLoading) return;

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

    if (activeMode === "rag") {
      // ─── WEEK 4: Retrieval-Augmented Generation (RAG) ─────────────────────────
      setIsLoading(true);
      setStreamedAnswer("");
      setToolTraces([]);
      setRetrievedChunks([]);
      setModelLabel("");

      try {
        const { data, error: apiErr } = await queryRAG({
          query: activeQuery,
          top_k: 3,
          gemini_api_key: userKey,
        });

        if (apiErr) {
          setError(apiErr.message);
        } else if (data) {
          setStreamedAnswer(data.answer);
          setRetrievedChunks(data.retrieved_chunks || []);
          setModelLabel(data.model_used);
        }
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "RAG query execution failed.");
      } finally {
        setIsLoading(false);
      }
    } else if (activeMode === "tools") {
      // ─── WEEK 3: Function Calling / Tool Use Execution ─────────────────────────
      setIsLoading(true);
      setStreamedAnswer("");
      setToolTraces([]);
      setRetrievedChunks([]);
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
        setIsLoading(false);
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
      setRetrievedChunks([]);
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

  const getActivePrompts = () => {
    if (activeMode === "rag") return ragPrompts;
    if (activeMode === "tools") return toolPrompts;
    return streamingPrompts;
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
              width: "40px",
              height: "40px",
              borderRadius: "10px",
              background:
                activeMode === "rag"
                  ? "linear-gradient(135deg, #0284c7 0%, #6366f1 100%)"
                  : activeMode === "tools"
                  ? "linear-gradient(135deg, #0d9488 0%, #2563eb 100%)"
                  : "linear-gradient(135deg, #4f46e5 0%, #06b6d4 100%)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "white",
            }}
          >
            {activeMode === "rag" ? (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2.5-2.5Z" />
                <path d="M6 6h10M6 10h10M6 14h6" />
              </svg>
            ) : activeMode === "tools" ? (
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
              {activeMode === "rag"
                ? "Clinical Monograph RAG Engine"
                : activeMode === "tools"
                ? "Autonomous Clinical Tool Agent"
                : "Live Clinical AI Consultant"}
            </h3>
            <p style={{ fontSize: "12px", color: "#64748b", margin: 0 }}>
              {activeMode === "rag"
                ? "Week 4 · Cosine Vector Store Retrieval & Citation-Grounded Synthesis"
                : activeMode === "tools"
                ? "Week 3 · Dynamic Function Calling (Database search, drug interactions & monographs)"
                : "Week 2 · Server-Sent Events (SSE) streaming answers word-by-word"}
            </p>
          </div>
        </div>

        {/* Mode Selector Tabs (Weeks 4, 3, 2) */}
        <div style={{ display: "flex", backgroundColor: "#f1f5f9", padding: "3px", borderRadius: "10px", border: "1px solid #e2e8f0" }}>
          <button
            type="button"
            onClick={() => setActiveMode("rag")}
            style={{
              padding: "6px 12px",
              borderRadius: "8px",
              border: "none",
              fontSize: "12px",
              fontWeight: 600,
              cursor: "pointer",
              backgroundColor: activeMode === "rag" ? "white" : "transparent",
              color: activeMode === "rag" ? "#0284c7" : "#64748b",
              boxShadow: activeMode === "rag" ? "0 1px 3px rgba(0,0,0,0.1)" : "none",
              transition: "all 0.15s ease",
            }}
          >
            📚 RAG (W4)
          </button>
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
          {activeMode === "rag"
            ? "Test Vector Store Retrieval over Official Pharmacopeias:"
            : activeMode === "tools"
            ? "Test Autonomous Database Function Calls:"
            : "Suggested Inquiries:"}
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
          {getActivePrompts().map((p, idx) => (
            <button
              key={idx}
              type="button"
              disabled={isStreaming || isLoading}
              onClick={() => handleAsk(p)}
              style={{
                fontSize: "12px",
                padding: "6px 12px",
                borderRadius: "20px",
                border: "1px solid #e2e8f0",
                backgroundColor: "#f8fafc",
                color: "#334155",
                cursor: (isStreaming || isLoading) ? "not-allowed" : "pointer",
                transition: "all 0.15s ease",
              }}
              className={
                activeMode === "rag"
                  ? "hover:border-sky-400 hover:bg-sky-50"
                  : activeMode === "tools"
                  ? "hover:border-teal-400 hover:bg-teal-50"
                  : "hover:border-indigo-400 hover:bg-indigo-50"
              }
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
          disabled={isStreaming || isLoading}
          placeholder={
            activeMode === "rag"
              ? "e.g. What are the hepatic warnings and maximum doses for Paracetamol?"
              : activeMode === "tools"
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
            backgroundColor: (isStreaming || isLoading) ? "#f1f5f9" : "white",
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
            disabled={!question.trim() || isLoading}
            style={{
              padding: "10px 22px",
              backgroundColor:
                activeMode === "rag"
                  ? (question.trim() && !isLoading ? "#0284c7" : "#94a3b8")
                  : activeMode === "tools"
                  ? (question.trim() && !isLoading ? "#0d9488" : "#94a3b8")
                  : (question.trim() && !isLoading ? "#4f46e5" : "#94a3b8"),
              color: "white",
              borderRadius: "10px",
              border: "none",
              fontWeight: 600,
              fontSize: "14px",
              cursor: (question.trim() && !isLoading) ? "pointer" : "not-allowed",
              transition: "background-color 0.2s",
            }}
          >
            {isLoading ? "Querying..." : activeMode === "rag" ? "Search RAG" : activeMode === "tools" ? "Ask Agent" : "Stream Answer"}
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

      {/* Loading Vector Search Indicator */}
      {isLoading && (
        <div
          style={{
            backgroundColor: activeMode === "rag" ? "#f0f9ff" : "#f0fdfa",
            border: `1px solid ${activeMode === "rag" ? "#bae6fd" : "#99f6e4"}`,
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
              border: `3px solid ${activeMode === "rag" ? "#0284c7" : "#0d9488"}`,
              borderTopColor: "transparent",
              borderRadius: "50%",
              animation: "spin 1s linear infinite",
            }}
          />
          <div>
            <div style={{ fontSize: "13px", fontWeight: 600, color: activeMode === "rag" ? "#0369a1" : "#0f766e" }}>
              {activeMode === "rag" ? "Searching Clinical Vector Store..." : "Executing Autonomous Database Tools..."}
            </div>
            <div style={{ fontSize: "12px", color: activeMode === "rag" ? "#0284c7" : "#115e59" }}>
              {activeMode === "rag"
                ? "Calculating Cosine Similarity across Indian Pharmacopoeia & FDA chunks"
                : "Dispatched search_medicine_database and check_drug_interaction"}
            </div>
          </div>
        </div>
      )}

      {/* Retrieved Vector Chunks Drawer (Week 4 Viva Artifact) */}
      {retrievedChunks.length > 0 && (
        <div style={{ marginBottom: "16px" }}>
          <div style={{ fontSize: "11px", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.5px", color: "#0284c7", marginBottom: "8px" }}>
            Vector Store Retrieved Passages ({retrievedChunks.length}) — Cosine Similarity Ranked:
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {retrievedChunks.map((chunk, idx) => (
              <div
                key={idx}
                style={{
                  backgroundColor: "#f0f9ff",
                  border: "1px solid #e0f2fe",
                  borderRadius: "8px",
                  padding: "10px 14px",
                  fontSize: "12px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "4px" }}>
                  <div style={{ fontWeight: 600, color: "#0369a1" }}>
                    📚 [Source {idx + 1}]: {chunk.source_name} ({chunk.jurisdiction})
                  </div>
                  <span
                    style={{
                      fontSize: "11px",
                      fontWeight: 700,
                      backgroundColor: "#e0f2fe",
                      color: "#0369a1",
                      padding: "2px 8px",
                      borderRadius: "12px",
                    }}
                  >
                    Match: {(chunk.similarity_score * 100).toFixed(1)}%
                  </span>
                </div>
                <div style={{ fontSize: "11px", color: "#64748b", marginBottom: "4px" }}>
                  <strong>Subject:</strong> {chunk.medicine_name} &bull; <strong>Section:</strong> {chunk.section}
                </div>
                <div style={{ color: "#334155", fontStyle: "italic", fontSize: "12px" }}>
                  &ldquo;{chunk.text}&rdquo;
                </div>
              </div>
            ))}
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
            maxHeight: "420px",
            overflowY: "auto",
            position: "relative",
          }}
        >
          {answeredQuestion && (
            <div
              style={{
                fontWeight: 600,
                color: activeMode === "rag" ? "#0284c7" : activeMode === "tools" ? "#0f766e" : "#4f46e5",
                marginBottom: "8px",
                fontSize: "13px",
              }}
            >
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
