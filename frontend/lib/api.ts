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
  batch_number?: string | null;
  expiry_date?: string | null;
  regulatory_schedule?: string | null;
  is_expired?: boolean | null;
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
  batch_number?: string | null;
  expiry_date?: string | null;
  regulatory_schedule?: string | null;
  is_expired?: boolean | null;
}

export interface AnalysisConfirmItem {
  canonical_name: string;
  strength_numeric?: number | null;
  strength_unit?: string;
  basis?: string | null;
}

export interface AnalysisConfirmRequest {
  ingredients: AnalysisConfirmItem[];
  product_name?: string | null;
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

const SESSION_STORAGE_KEY = "medlens_session_id";
const SESSION_COOKIE_NAME = "medlens_guest_session";
let memorySessionToken: string | null = null;

function generateSessionToken(): string {
  if (typeof crypto !== "undefined") {
    if (typeof crypto.randomUUID === "function") {
      return `sess_${crypto.randomUUID().replace(/-/g, "")}`;
    }
    if (typeof crypto.getRandomValues === "function") {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
      return `sess_${hex}`;
    }
  }
  return `sess_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 14)}`;
}

function readSessionCookie(): string | null {
  if (typeof document === "undefined") return null;
  try {
    const match = document.cookie
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${SESSION_COOKIE_NAME}=`));
    if (!match) return null;
    const val = decodeURIComponent(match.slice(SESSION_COOKIE_NAME.length + 1)).trim();
    return val && val !== "default-session" ? val : null;
  } catch {
    return null;
  }
}

function writeSessionCookie(token: string): void {
  if (typeof document === "undefined") return;
  try {
    const secureAttr =
      typeof window !== "undefined" && window.location?.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=2592000; SameSite=Lax${secureAttr}`;
  } catch {
    // Ignore cookie write restrictions
  }
}

function persistSessionToken(token: string): void {
  memorySessionToken = token;
  try {
    localStorage.setItem(SESSION_STORAGE_KEY, token);
  } catch {
    // Ignore localStorage restrictions
  }
  try {
    sessionStorage.setItem(SESSION_STORAGE_KEY, token);
  } catch {
    // Ignore sessionStorage restrictions
  }
  writeSessionCookie(token);
}

/**
 * Retrieves or initializes a per-browser cryptographically random `sess_<uuid>` token
 * across localStorage, sessionStorage, cookie, and in-memory fallbacks.
 * Never falls back to a shared `"default-session"` token in browser contexts.
 */
export function getClientSessionId(): string {
  if (typeof window === "undefined") return "";
  const candidates: (string | null)[] = [];
  try {
    candidates.push(localStorage.getItem(SESSION_STORAGE_KEY));
  } catch {
    candidates.push(null);
  }
  try {
    candidates.push(sessionStorage.getItem(SESSION_STORAGE_KEY));
  } catch {
    candidates.push(null);
  }
  candidates.push(readSessionCookie(), memorySessionToken);

  const existing = candidates.find((c) => typeof c === "string" && c.trim().length > 0 && c !== "default-session");
  if (existing) {
    persistSessionToken(existing);
    return existing;
  }

  const fresh = generateSessionToken();
  persistSessionToken(fresh);
  return fresh;
}

/** Rotates the browser guest session token (used on logout to isolate subsequent guest sessions). */
export function rotateClientSessionId(): string {
  if (typeof window === "undefined") return "";
  memorySessionToken = null;
  try {
    localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage restrictions
  }
  try {
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage restrictions
  }
  const fresh = generateSessionToken();
  persistSessionToken(fresh);
  return fresh;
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
  const headers: Record<string, string> = {};
  if (sessionToken) {
    headers["X-Session-ID"] = sessionToken;
  }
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

export function sanitizeRedirectPath(raw: string | null, fallback = "/dashboard"): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return fallback;
  }
  return trimmed;
}

function isClientOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

const OFFLINE_ERROR: ApiError = {
  error_code: "ERR_OFFLINE",
  message: "You are offline. Reconnect to the internet to analyze medicines or manage your records.",
};

const DEFAULT_JSON_TIMEOUT_MS = 15_000;
const DEFAULT_UPLOAD_TIMEOUT_MS = 45_000;

class RequestTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`Request timed out after ${timeoutMs}ms`);
    this.name = "RequestTimeoutError";
  }
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const callerSignal = options.signal;
  if (callerSignal?.aborted) {
    throw new DOMException("The operation was aborted.", "AbortError");
  }

  const controller = new AbortController();
  let didTimeout = false;

  const onCallerAbort = () => controller.abort();
  callerSignal?.addEventListener("abort", onCallerAbort, { once: true });

  const timer = setTimeout(() => {
    didTimeout = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } catch (err: unknown) {
    if (didTimeout && !callerSignal?.aborted) {
      throw new RequestTimeoutError(timeoutMs);
    }
    throw err;
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener("abort", onCallerAbort);
  }
}

async function request<T>(
  path: string,
  options?: RequestInit,
  timeoutMs = DEFAULT_JSON_TIMEOUT_MS
): Promise<{ data: T | null; error: ApiError | null }> {
  if (isClientOffline()) {
    return { data: null, error: OFFLINE_ERROR };
  }
  try {
    const authHeaders = await getAuthHeaders();
    const res = await fetchWithTimeout(
      `${API_BASE}${path}`,
      {
        ...options,
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
          ...(options?.headers ?? {}),
        },
      },
      timeoutMs
    );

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
  } catch (err: unknown) {
    if (err instanceof RequestTimeoutError) {
      return {
        data: null,
        error: {
          error_code: "ERR_TIMEOUT",
          message: "Request timed out while waiting for the MedLens backend. If the server is waking up, please retry.",
        },
      };
    }
    if ((err instanceof DOMException && err.name === "AbortError") || options?.signal?.aborted) {
      return {
        data: null,
        error: {
          error_code: "ERR_ABORTED",
          message: "Request was cancelled.",
        },
      };
    }
    if (isClientOffline()) {
      return { data: null, error: OFFLINE_ERROR };
    }
    return {
      data: null,
      error: {
        error_code: "ERR_NETWORK",
        message: "Could not reach the MedLens backend. Please check your connection and try again.",
      },
    };
  }
}

// ─── API Functions ────────────────────────────────────────────────────────────

/** Upload a medicine packaging image and receive a tracking ID. */
export async function uploadAnalysis(
  file: File,
  signal?: AbortSignal,
  options?: { asyncMode?: boolean; timeoutMs?: number }
): Promise<{ data: AnalysisCreateResponse | null; error: ApiError | null }> {
  if (isClientOffline()) {
    return { data: null, error: OFFLINE_ERROR };
  }
  const formData = new FormData();
  formData.append("file", file);
  const query = options?.asyncMode ? "?async_mode=true" : "";
  const uploadUrl = `${API_BASE}/analyses${query}`;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_UPLOAD_TIMEOUT_MS;

  const parseErrorResponse = async (res: Response): Promise<ApiError> => {
    const rawErr = await res.json().catch(() => ({ error_code: "ERR_UPLOAD", message: res.statusText }));
    return {
      error_code: rawErr.error_code ?? "ERR_UPLOAD",
      message:
        rawErr.message ??
        (typeof rawErr.detail === "string" ? rawErr.detail : res.statusText || "Upload failed"),
      details: rawErr.details,
    };
  };

  try {
    const authHeaders = await getAuthHeaders();
    const res = await fetchWithTimeout(
      uploadUrl,
      {
        method: "POST",
        body: formData,
        headers: {
          ...authHeaders,
        },
        signal,
      },
      timeoutMs
    );

    if (!res.ok) {
      return { data: null, error: await parseErrorResponse(res) };
    }

    const data = await res.json();
    return { data: data as AnalysisCreateResponse, error: null };
  } catch (err: unknown) {
    if (err instanceof RequestTimeoutError) {
      return {
        data: null,
        error: {
          error_code: "ERR_TIMEOUT",
          message: "Upload timed out waiting for the analysis server. Please retry in a few seconds.",
        },
      };
    }
    if ((err instanceof DOMException && err.name === "AbortError") || signal?.aborted) {
      return {
        data: null,
        error: { error_code: "ERR_ABORTED", message: "Upload cancelled." },
      };
    }
    if (isClientOffline()) {
      return { data: null, error: OFFLINE_ERROR };
    }
    // Retry once if free-tier Render is waking up from sleep
    try {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      if (signal?.aborted) {
        return { data: null, error: { error_code: "ERR_ABORTED", message: "Upload cancelled." } };
      }
      const authHeaders = await getAuthHeaders();
      const retryRes = await fetchWithTimeout(
        uploadUrl,
        {
          method: "POST",
          body: formData,
          headers: { ...authHeaders },
          signal,
        },
        timeoutMs
      );
      if (retryRes.ok) {
        const retryData = await retryRes.json();
        return { data: retryData as AnalysisCreateResponse, error: null };
      }
      return { data: null, error: await parseErrorResponse(retryRes) };
    } catch (retryErr: unknown) {
      if (retryErr instanceof RequestTimeoutError) {
        return {
          data: null,
          error: {
            error_code: "ERR_TIMEOUT",
            message: "Upload timed out waiting for the analysis server. Please retry in a few seconds.",
          },
        };
      }
      if ((retryErr instanceof DOMException && retryErr.name === "AbortError") || signal?.aborted) {
        return { data: null, error: { error_code: "ERR_ABORTED", message: "Upload cancelled." } };
      }
      if (isClientOffline()) {
        return { data: null, error: OFFLINE_ERROR };
      }
    }

    return {
      data: null,
      error: {
        error_code: "ERR_NETWORK",
        message:
          "Upload failed. If the backend was idle, cloud workers take ~30–45 seconds to wake from sleep. Please wait a moment and try again.",
      },
    };
  }
}

/** Analyze medicine directly by typed brand or generic salt name (multimodal fallback). */
export async function createTextAnalysis(
  query: string,
  signal?: AbortSignal
): Promise<{ data: AnalysisCreateResponse | null; error: ApiError | null }> {
  return request<AnalysisCreateResponse>("/analyses/text", {
    method: "POST",
    body: JSON.stringify({ query }),
    signal,
  });
}

/** Retrieve a completed analysis report by ID. */
export async function getAnalysis(
  analysisId: string,
  signal?: AbortSignal
): Promise<{ data: AnalysisResponse | null; error: ApiError | null }> {
  return request<AnalysisResponse>(`/analyses/${analysisId}`, { signal });
}

/** Re-verify user-edited salt names and strengths against the pharmacopeia DB without re-uploading. */
export async function confirmAnalysisIngredients(
  analysisId: string,
  payload: AnalysisConfirmRequest,
  signal?: AbortSignal
): Promise<{ data: AnalysisResponse | null; error: ApiError | null }> {
  return request<AnalysisResponse>(`/analyses/${encodeURIComponent(analysisId)}/confirm`, {
    method: "PATCH",
    body: JSON.stringify(payload),
    signal,
  });
}

/** Revoke server-side Firebase JWT session on logout (best-effort, bounded timeout). */
export async function revokeAuthSession(): Promise<boolean> {
  const { data } = await request<{ status: string }>(
    "/auth/revoke",
    { method: "POST" },
    5000
  );
  return data?.status === "revoked";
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
  limit = 50,
  signal?: AbortSignal
): Promise<{ data: AnalysisSummary[] | null; error: ApiError | null }> {
  return request<AnalysisSummary[]>(`/analyses?limit=${limit}`, { signal });
}

export interface AnalysisJobStatus {
  analysis_id: string;
  status: string;
  stage: string;
  progress_pct: number;
  message?: string;
  error_detail?: string | null;
}

const TERMINAL_ANALYSIS_STATES = new Set([
  "completed",
  "failed",
  "verified",
  "partially_verified",
  "needs_confirmation",
  "unable_to_verify",
]);

export function isTerminalAnalysisStage(stageOrStatus?: string | null): boolean {
  if (!stageOrStatus) return false;
  return TERMINAL_ANALYSIS_STATES.has(stageOrStatus.toLowerCase());
}

/** Retrieve real-time stage status for an async scan job. */
export async function getAnalysisStatus(
  analysisId: string,
  signal?: AbortSignal
): Promise<{ data: AnalysisJobStatus | null; error: ApiError | null }> {
  return request<AnalysisJobStatus>(`/analyses/${encodeURIComponent(analysisId)}/status`, {
    signal,
  });
}

/**
 * Subscribe to real-time SSE pipeline telemetry (`GET /analyses/{id}/stream`),
 * automatically falling back to `/status` polling if SSE is interrupted.
 */
export async function streamAnalysisProgress(
  analysisId: string,
  onProgress: (event: AnalysisJobStatus) => void,
  onError: (err: ApiError) => void,
  signal?: AbortSignal
): Promise<void> {
  if (isClientOffline()) {
    onError(OFFLINE_ERROR);
    return;
  }

  let reachedTerminal = false;

  const pollUntilTerminal = async () => {
    const maxAttempts = 90;
    for (let i = 0; i < maxAttempts; i++) {
      if (signal?.aborted) return;
      const { data, error } = await getAnalysisStatus(analysisId, signal);
      if (signal?.aborted) return;
      if (error) {
        if (error.error_code !== "ERR_ABORTED") onError(error);
        return;
      }
      if (data) {
        onProgress(data);
        if (isTerminalAnalysisStage(data.stage) || isTerminalAnalysisStage(data.status)) {
          reachedTerminal = true;
          return;
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 800));
    }
    if (!signal?.aborted && !reachedTerminal) {
      onError({
        error_code: "ERR_TIMEOUT",
        message: "Analysis timed out while waiting for verification stages to complete.",
      });
    }
  };

  try {
    const authHeaders = await getAuthHeaders();
    const res = await fetch(`${API_BASE}/analyses/${encodeURIComponent(analysisId)}/stream`, {
      method: "GET",
      headers: {
        Accept: "text/event-stream",
        ...authHeaders,
      },
      signal,
    });

    if (!res.ok) {
      if (res.status === 401 || res.status === 403 || res.status === 404) {
        const rawErr = await res.json().catch(() => ({ error_code: "ERR_STATUS", message: res.statusText }));
        onError({
          error_code: rawErr.error_code ?? "ERR_STATUS",
          message:
            rawErr.message ??
            (typeof rawErr.detail === "string" ? rawErr.detail : res.statusText || "Unable to stream status."),
        });
        return;
      }
      await pollUntilTerminal();
      return;
    }

    if (!res.body) {
      await pollUntilTerminal();
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split("\n\n");
      buffer = frames.pop() ?? "";

      for (const frame of frames) {
        for (const rawLine of frame.split("\n")) {
          const line = rawLine.trim();
          if (!line.startsWith("data:")) continue;
          const jsonText = line.slice(5).trim();
          if (!jsonText) continue;
          try {
            const payload = JSON.parse(jsonText) as AnalysisJobStatus;
            onProgress(payload);
            if (isTerminalAnalysisStage(payload.stage) || isTerminalAnalysisStage(payload.status)) {
              reachedTerminal = true;
              return;
            }
          } catch {
            // Ignore partial or heartbeat SSE lines
          }
        }
      }
    }

    if (!reachedTerminal && !signal?.aborted) {
      await pollUntilTerminal();
    }
  } catch (err: unknown) {
    if ((err instanceof DOMException && err.name === "AbortError") || signal?.aborted) {
      return;
    }
    if (isClientOffline()) {
      onError(OFFLINE_ERROR);
      return;
    }
    await pollUntilTerminal();
  }
}

/** Delete a historical scan record owned by the current session. */
export async function deleteAnalysis(
  analysisId: string
): Promise<{ data: boolean | null; error: ApiError | null }> {
  return request<boolean>(`/analyses/${encodeURIComponent(analysisId)}`, {
    method: "DELETE",
  });
}

export interface AccountDataDeleteResponse {
  deleted_analyses: number;
  deleted_feedback: number;
}

/** Permanently delete all backend scan analyses and feedback owned by the current session. */
export async function deleteAllUserData(): Promise<{
  data: AccountDataDeleteResponse | null;
  error: ApiError | null;
}> {
  return request<AccountDataDeleteResponse>("/account/data", {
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
  productIdB: string,
  signal?: AbortSignal
): Promise<{ data: ComparisonResponse | null; error: ApiError | null }> {
  return request<ComparisonResponse>(`/comparisons`, {
    method: "POST",
    body: JSON.stringify({ product_id_a: productIdA, product_id_b: productIdB }),
    signal,
  });
}

/** Check interactions between ingredients. */
export async function checkInteractions(
  ingredientIds: string[],
  signal?: AbortSignal
): Promise<{ data: InteractionRecord[] | null; error: ApiError | null }> {
  return request<InteractionRecord[]>(`/interactions/check`, {
    method: "POST",
    body: JSON.stringify({ ingredient_ids: ingredientIds }),
    signal,
  });
}

/** Health check. */
export async function checkHealth(): Promise<boolean> {
  const { data } = await request<{ status: string }>(`/health`);
  return data?.status === "healthy" || data?.status === "ok";
}

/** Non-blocking backend wake-up ping with bounded 8s timeout (swallows errors). */
export async function pingBackendHealth(): Promise<boolean> {
  try {
    const { data } = await request<{ status: string }>(`/health`, undefined, 8000);
    return data?.status === "healthy" || data?.status === "ok";
  } catch {
    return false;
  }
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
  return request<PersonalizeResponse>(
    `/personalize`,
    {
      method: "POST",
      body: JSON.stringify(req),
    },
    35_000
  );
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
  if (isClientOffline()) {
    onError(OFFLINE_ERROR.message);
    return;
  }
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
  payload: AgentQueryPayload,
  signal?: AbortSignal
): Promise<{ data: AgentQueryResponse | null; error: ApiError | null }> {
  return request<AgentQueryResponse>("/personalize/agent/query", {
    method: "POST",
    body: JSON.stringify(payload),
    signal,
  });
}

// ─── Retrieval-Augmented Generation (RAG) (Kalvium: Week 4 Placement Milestone)

export interface RetrievedChunk {
  chunk_id: string;
  medicine_name: string;
  source_name: string;
  source_url?: string;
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
  payload: RAGQueryPayload,
  signal?: AbortSignal
): Promise<{ data: RAGQueryResponse | null; error: ApiError | null }> {
  return request<RAGQueryResponse>("/personalize/rag/query", {
    method: "POST",
    body: JSON.stringify(payload),
    signal,
  });
}
