/**
 * MedLens API Client
 * Typed, centralized HTTP client for all backend API calls.
 * Falls back gracefully when backend is unavailable (dev mode).
 */

import { auth, isFirebaseConfigured } from "@/lib/firebase";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api/v1";
const GEMINI_API_KEY_STORAGE_KEY = "medlens_gemini_api_key";

// ─── Types ────────────────────────────────────────────────────────────────────

export type VerificationState =
  | "verified"
  | "partially_verified"
  | "needs_confirmation"
  | "unable_to_verify";

export type ComparisonOutcome = "match" | "difference" | "unknown" | "conflict" | "not_applicable";

export interface EvidenceSource {
  name: string;
  url: string;
  source_id?: string;
  jurisdiction?: string;
  retrieval_date?: string;
}

export interface Strength {
  raw_text: string;
  numeric_value?: number;
  unit: string;
  basis?: string;
}

export interface IngredientReport {
  canonical_name: string;
  raw_label_text: string;
  strength: Strength;
  role: "active" | "inactive" | "unknown";
  confidence: number;
  explanation: string;
  therapeutic_purpose: string;
  evidence_sources: EvidenceSource[];
}

export interface SafetyProfile {
  purpose_summary: string;
  precautions: string[];
  contraindications: string[];
  adverse_effects: string[];
}

export interface ProductReport {
  id?: string;
  detected_name: string;
  dosage_form: string;
  manufacturer?: string;
  is_verified: boolean;
}

export interface AnalysisSummary {
  analysis_id: string;
  status: string;
  image_sha256: string;
  detected_name: string;
  dosage_form: string;
  active_ingredients: string[];
  confidence_score: number;
  created_at: string;
  processing_time_ms: number;
}

export interface MultidimensionalConfidence {
  ocr_quality: number;
  extraction_quality: number;
  identity_confidence: number;
  evidence_coverage: number;
}

export interface AnalysisCreateResponse {
  analysis_id: string;
  status: string;
  created_at: string;
}

export interface AnalysisResponse {
  analysis_id: string;
  status: VerificationState;
  processing_time_ms: number;
  confidence: MultidimensionalConfidence;
  product: ProductReport;
  active_ingredients: IngredientReport[];
  inactive_ingredients: IngredientReport[];
  safety_profile: SafetyProfile;
  uncertainties: string[];
  audit_hash: string;
  sources: EvidenceSource[];
  limitations: string[];
}

export interface AttributeComparison {
  field: string;
  result: ComparisonOutcome;
  evidence: string[];
  reason?: string;
}

export interface StrengthDelta {
  difference_detected: boolean;
  numeric_delta?: number;
  unit?: string;
  warning?: string;
}

export interface ComparisonResponse {
  comparison_status: string;
  medicine_a: { product_id: string; name: string; manufacturer?: string };
  medicine_b: { product_id: string; name: string; manufacturer?: string };
  attributes: AttributeComparison[];
  strength_delta?: StrengthDelta;
  excipient_differences: string[];
  therapeutic_equivalence: { status: string; note: string };
  limitations: string[];
  sources: string[];
}

export interface InteractionRecord {
  ingredient_a: string;
  ingredient_b: string;
  severity: string;
  clinical_effect: string;
  source_id: string;
  coverage_note: string;
}

export type ApiError = {
  error_code: string;
  message: string;
  details?: Record<string, unknown>;
};

/** Retrieves or initializes cryptographically random session token for record access control (ML-046). */
export function getClientSessionId(): string {
  if (typeof window === "undefined") return "default-session";
  try {
    let sess = localStorage.getItem("medlens_session_id");
    if (!sess) {
      sess = `sess_${crypto.randomUUID().replace(/-/g, "")}`;
      localStorage.setItem("medlens_session_id", sess);
    }
    return sess;
  } catch {
    return "default-session";
  }
}

/**
 * Read user-supplied Gemini BYOK key from sessionStorage.
 * Performs a one-time migration if a legacy value remains in localStorage.
 */
export function getStoredGeminiApiKey(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const sessionKey = sessionStorage.getItem(GEMINI_API_KEY_STORAGE_KEY);
    if (sessionKey) return sessionKey;

    const legacyKey = localStorage.getItem(GEMINI_API_KEY_STORAGE_KEY);
    if (legacyKey) {
      const trimmed = legacyKey.trim();
      if (trimmed) {
        sessionStorage.setItem(GEMINI_API_KEY_STORAGE_KEY, trimmed);
      }
      localStorage.removeItem(GEMINI_API_KEY_STORAGE_KEY);
      return trimmed || null;
    }
    return null;
  } catch {
    return null;
  }
}

/** Store user-supplied Gemini BYOK key in sessionStorage only (never localStorage). */
export function setStoredGeminiApiKey(apiKey: string): void {
  if (typeof window === "undefined") return;
  try {
    const trimmed = apiKey.trim();
    if (trimmed) {
      sessionStorage.setItem(GEMINI_API_KEY_STORAGE_KEY, trimmed);
    } else {
      sessionStorage.removeItem(GEMINI_API_KEY_STORAGE_KEY);
    }
    localStorage.removeItem(GEMINI_API_KEY_STORAGE_KEY);
  } catch {
    // Ignore storage access restrictions
  }
}

/** Remove user-supplied Gemini BYOK key from both sessionStorage and localStorage. */
export function clearStoredGeminiApiKey(): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(GEMINI_API_KEY_STORAGE_KEY);
  } catch {
    // Ignore storage access restrictions
  }
  try {
    localStorage.removeItem(GEMINI_API_KEY_STORAGE_KEY);
  } catch {
    // Ignore storage access restrictions
  }
}

// ─── HTTP Helper ──────────────────────────────────────────────────────────────

async function getAuthHeaders(): Promise<Record<string, string>> {
  const sessionToken = getClientSessionId();
  const headers: Record<string, string> = {
    "X-Session-ID": sessionToken,
  };
  if (typeof window !== "undefined") {
    if (isFirebaseConfigured && auth?.currentUser) {
      try {
        const freshToken = await auth.currentUser.getIdToken();
        if (freshToken) {
          localStorage.setItem("medlens_auth_token", freshToken);
          headers["Authorization"] = `Bearer ${freshToken}`;
          return headers;
        }
      } catch {
        // Fall back to cached token if Firebase refresh temporarily fails
      }
    }
    try {
      const authToken = localStorage.getItem("medlens_auth_token");
      if (authToken) {
        headers["Authorization"] = `Bearer ${authToken}`;
      }
    } catch {
      // Ignore storage access restrictions
    }
  }
  return headers;
}

async function request<T>(
  path: string,
  options?: RequestInit
): Promise<{ data: T | null; error: ApiError | null }> {
  try {
    const authHeaders = await getAuthHeaders();
    const res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...authHeaders,
        ...(options?.headers ?? {}),
      },
    });

    if (!res.ok) {
      const rawErr = await res.json().catch(() => ({ error_code: "ERR_UNKNOWN", message: res.statusText }));
      const err: ApiError = {
        error_code: rawErr.error_code ?? "ERR_UNKNOWN",
        message:
          rawErr.message ??
          (typeof rawErr.detail === "string" ? rawErr.detail : res.statusText || "Request failed"),
        details: rawErr.details,
      };
      return { data: null, error: err };
    }

    if (res.status === 204 || res.status === 205) {
      return { data: true as unknown as T, error: null };
    }

    const text = await res.text();
    if (!text) {
      return { data: true as unknown as T, error: null };
    }

    const data = JSON.parse(text);
    return { data: data as T, error: null };
  } catch {
    return {
      data: null,
      error: {
        error_code: "ERR_NETWORK",
        message: "Could not reach the MedLens backend. Ensure the server is running on port 8000.",
      },
    };
  }
}

// ─── API Functions ────────────────────────────────────────────────────────────

/** Upload a medicine packaging image and receive a tracking ID. */
export async function uploadAnalysis(
  file: File
): Promise<{ data: AnalysisCreateResponse | null; error: ApiError | null }> {
  const formData = new FormData();
  formData.append("file", file);

  try {
    const authHeaders = await getAuthHeaders();
    const res = await fetch(`${API_BASE}/analyses`, {
      method: "POST",
      body: formData,
      headers: {
        ...authHeaders,
      },
      // Do NOT set Content-Type header for multipart; browser sets it with boundary
    });

    if (!res.ok) {
      const rawErr = await res.json().catch(() => ({ error_code: "ERR_UPLOAD", message: res.statusText }));
      const err: ApiError = {
        error_code: rawErr.error_code ?? "ERR_UPLOAD",
        message:
          rawErr.message ??
          (typeof rawErr.detail === "string" ? rawErr.detail : res.statusText || "Upload failed"),
        details: rawErr.details,
      };
      return { data: null, error: err };
    }

    const data = await res.json();
    return { data: data as AnalysisCreateResponse, error: null };
  } catch {
    // Retry once if free-tier Render is waking up from sleep
    try {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      const authHeaders = await getAuthHeaders();
      const retryRes = await fetch(`${API_BASE}/analyses`, {
        method: "POST",
        body: formData,
        headers: { ...authHeaders },
      });
      if (retryRes.ok) {
        const retryData = await retryRes.json();
        return { data: retryData as AnalysisCreateResponse, error: null };
      }
    } catch {
      // Fall through to explanatory error message
    }

    return {
      data: null,
      error: {
        error_code: "ERR_NETWORK",
        message:
          "Upload failed. If the backend was idle, Render takes ~45 seconds to spin up from sleep. Please wait a few seconds and try again.",
      },
    };
  }
}

/** Analyze medicine directly by typed brand or generic salt name (multimodal fallback). */
export async function createTextAnalysis(
  query: string
): Promise<{ data: AnalysisCreateResponse | null; error: ApiError | null }> {
  return request<AnalysisCreateResponse>("/analyses/text", {
    method: "POST",
    body: JSON.stringify({ query }),
  });
}

/** Retrieve a completed analysis report by ID. */
export async function getAnalysis(
  analysisId: string
): Promise<{ data: AnalysisResponse | null; error: ApiError | null }> {
  return request<AnalysisResponse>(`/analyses/${analysisId}`);
}

/** Poll analysis status (for real-time pipeline progress). */
export async function pollAnalysis(
  analysisId: string,
  onProgress: (status: string) => void,
  maxAttempts = 30
): Promise<AnalysisResponse | null> {
  for (let i = 0; i < maxAttempts; i++) {
    await new Promise((r) => setTimeout(r, 1000)); // 1 second interval
    const { data, error } = await getAnalysis(analysisId);

    if (error) {
      onProgress("error");
      return null;
    }

    if (data) {
      const s = data.status;
      onProgress(s);
      if (
        s === "verified" ||
        s === "partially_verified" ||
        s === "needs_confirmation" ||
        s === "unable_to_verify"
      ) {
        return data;
      }
    }
  }
  return null;
}

/** Get list of historical scans. */
export async function getAnalyses(
  limit = 50
): Promise<{ data: AnalysisSummary[] | null; error: ApiError | null }> {
  return request<AnalysisSummary[]>(`/analyses?limit=${limit}`);
}

/** Delete a historical scan record owned by the current session. */
export async function deleteAnalysis(
  analysisId: string
): Promise<{ data: boolean | null; error: ApiError | null }> {
  return request<boolean>(`/analyses/${encodeURIComponent(analysisId)}`, {
    method: "DELETE",
  });
}

/** Search the product catalog. */
export async function searchProducts(
  query: string
): Promise<{ data: ProductReport[] | null; error: ApiError | null }> {
  return request<ProductReport[]>(`/products/search?q=${encodeURIComponent(query)}`);
}

/** Get a product by ID. */
export async function getProduct(
  productId: string
): Promise<{ data: ProductReport | null; error: ApiError | null }> {
  return request<ProductReport>(`/products/${productId}`);
}

/** Compare two products deterministically. */
export async function compareProducts(
  productIdA: string,
  productIdB: string
): Promise<{ data: ComparisonResponse | null; error: ApiError | null }> {
  return request<ComparisonResponse>(`/comparisons`, {
    method: "POST",
    body: JSON.stringify({ product_id_a: productIdA, product_id_b: productIdB }),
  });
}

/** Check interactions between ingredients. */
export async function checkInteractions(
  ingredientIds: string[]
): Promise<{ data: InteractionRecord[] | null; error: ApiError | null }> {
  return request<InteractionRecord[]>(`/interactions/check`, {
    method: "POST",
    body: JSON.stringify({ ingredient_ids: ingredientIds }),
  });
}

/** Health check. */
export async function checkHealth(): Promise<boolean> {
  const { data } = await request<{ status: string }>(`/health`);
  return data?.status === "ok";
}

// ─── Personalization & BYOK Gemini API ─────────────────────────────────────────

export interface AllergyMatch {
  allergen: string;
  severity: "none" | "low" | "moderate" | "high";
  reaction_type: string;
  explanation: string;
}

export interface ConditionMatch {
  condition: string;
  compatibility: "beneficial" | "compatible" | "caution" | "contraindicated";
  clinical_note: string;
}

export interface PersonalizeRequest {
  analysis_id?: string;
  product_name?: string;
  active_ingredients?: string[];
  dosages?: string[];
  manufacturer?: string;
  user_allergies?: string[];
  user_conditions?: string[];
  gemini_api_key?: string;
}

export interface PersonalizeResponse {
  analysis_id?: string;
  is_ai_enhanced: boolean;
  model_name?: string;
  overall_safety_rating: "safe" | "caution" | "high_risk" | "contraindicated";
  executive_summary: string;
  allergy_matches: AllergyMatch[];
  condition_matches: ConditionMatch[];
  personalized_precautions: string[];
  tailored_dosage_advice?: string;
  questions_for_doctor: string[];
  disclaimer: string;
}

export interface VerifyKeyResponse {
  valid: boolean;
  message: string;
  model_tested?: string;
}

/** Evaluate medicine safety tailored to user's allergies and pre-existing conditions (optional BYOK Gemini). */
export async function personalizeAnalysis(
  req: PersonalizeRequest
): Promise<{ data: PersonalizeResponse | null; error: ApiError | null }> {
  return request<PersonalizeResponse>(`/personalize`, {
    method: "POST",
    body: JSON.stringify(req),
  });
}

/** Test-validate a user-supplied Gemini API key. */
export async function verifyGeminiKey(
  apiKey: string
): Promise<{ data: VerifyKeyResponse | null; error: ApiError | null }> {
  return request<VerifyKeyResponse>(`/personalize/verify-key`, {
    method: "POST",
    body: JSON.stringify({ gemini_api_key: apiKey }),
  });
}

// ─── MongoDB NoSQL Scan Feedback CRUD (Kalvium Rubric) ──────────────────────

export interface FeedbackCreateInput {
  analysis_id?: string;
  medicine_name?: string;
  rating: number;
  comment: string;
  category?: string;
  is_verified_by_pharmacist?: boolean;
}

export interface FeedbackDoc {
  id: string;
  analysis_id?: string;
  medicine_name?: string;
  rating: number;
  comment: string;
  category: string;
  is_verified_by_pharmacist: boolean;
  status: string;
  created_at: string;
  updated_at: string;
}

/** Create a new feedback document in MongoDB (CRUD: CREATE) */
export async function createFeedback(
  data: FeedbackCreateInput
): Promise<{ data: FeedbackDoc | null; error: ApiError | null }> {
  return request<FeedbackDoc>(`/feedback`, {
    method: "POST",
    body: JSON.stringify(data),
  });
}

/** List feedback documents from MongoDB (CRUD: READ) */
export async function listFeedback(
  category?: string
): Promise<{ data: FeedbackDoc[] | null; error: ApiError | null }> {
  const query = category ? `?category=${encodeURIComponent(category)}` : "";
  return request<FeedbackDoc[]>(`/feedback${query}`);
}

/** Update an existing feedback document in MongoDB (CRUD: UPDATE) */
export async function updateFeedback(
  id: string,
  updates: Partial<FeedbackCreateInput> & { status?: string }
): Promise<{ data: FeedbackDoc | null; error: ApiError | null }> {
  return request<FeedbackDoc>(`/feedback/${id}`, {
    method: "PUT",
    body: JSON.stringify(updates),
  });
}

/** Delete a feedback document from MongoDB (CRUD: DELETE) */
export async function deleteFeedback(
  id: string
): Promise<{ data: boolean | null; error: ApiError | null }> {
  return request<boolean>(`/feedback/${id}`, {
    method: "DELETE",
  });
}

// ─── Streaming AI Consultation (Kalvium: Week 2 Streaming Responses) ────────

export interface ChatStreamPayload {
  product_name: string;
  active_ingredients: string[];
  dosages: string[];
  user_question: string;
  user_allergies: string[];
  user_conditions: string[];
  gemini_api_key?: string;
}

/**
 * Stream clinical AI answers word-by-word via Server-Sent Events (SSE).
 * (Kalvium Placement Milestone Week 2: Streaming Responses)
 * Uses ReadableStream and TextDecoder to update UI in real-time.
 */
export async function streamChat(
  payload: ChatStreamPayload,
  onChunk: (chunk: string) => void,
  onDone: () => void,
  onError: (err: string) => void,
  signal?: AbortSignal
): Promise<void> {
  try {
    const authHeaders = await getAuthHeaders();
    const response = await fetch(`${API_BASE}/personalize/chat/stream`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...authHeaders,
      },
      body: JSON.stringify(payload),
      signal,
    });

    if (!response.ok) {
      const errBody = await response.json().catch(() => ({ message: response.statusText }));
      onError(errBody.message || "Failed to establish streaming response.");
      return;
    }

    if (!response.body) {
      onError("Streaming response body is null.");
      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.startsWith("data: ")) {
          try {
            const data = JSON.parse(trimmed.slice(6));
            if (data.chunk) {
              onChunk(data.chunk);
            }
            if (data.done) {
              onDone();
              return;
            }
          } catch {
            // Ignore partial SSE framing errors
          }
        }
      }
    }
    onDone();
  } catch (err: unknown) {
    if (signal?.aborted) return;
    const msg = err instanceof Error ? err.message : "Streaming connection failed.";
    onError(msg);
  }
}

// ─── Function Calling / Tool Use (Kalvium: Week 3 Placement Milestone) ───────

export interface ToolCallTrace {
  tool_name: string;
  tool_args: Record<string, unknown>;
  tool_result: Record<string, unknown>;
}

export interface AgentQueryPayload {
  user_query: string;
  current_product?: string;
  user_allergies?: string[];
  user_conditions?: string[];
  gemini_api_key?: string;
}

export interface AgentQueryResponse {
  answer: string;
  tool_calls: ToolCallTrace[];
  is_ai_powered: boolean;
  model_used: string;
}

/**
 * Query the Clinical AI Agent with Function Calling / Tool Use.
 * (Kalvium Placement Milestone Week 3: Function Calling / Tool Use)
 */
export async function queryClinicalAgent(
  payload: AgentQueryPayload
): Promise<{ data: AgentQueryResponse | null; error: ApiError | null }> {
  return request<AgentQueryResponse>("/personalize/agent/query", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// ─── Retrieval-Augmented Generation (RAG) (Kalvium: Week 4 Placement Milestone)

export interface RetrievedChunk {
  chunk_id: string;
  medicine_name: string;
  source_name: string;
  jurisdiction: string;
  section: string;
  text: string;
  similarity_score: number;
}

export interface RAGQueryPayload {
  query: string;
  top_k?: number;
  gemini_api_key?: string;
}

export interface RAGQueryResponse {
  query: string;
  answer: string;
  retrieved_chunks: RetrievedChunk[];
  model_used: string;
}

/**
 * Query the Clinical RAG Engine over Pharmacopeial Vector Store.
 * (Kalvium Placement Milestone Week 4: RAG Vector Embeddings & Retrieval)
 */
export async function queryRAG(
  payload: RAGQueryPayload
): Promise<{ data: RAGQueryResponse | null; error: ApiError | null }> {
  return request<RAGQueryResponse>("/personalize/rag/query", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
