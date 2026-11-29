// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getAnalyses, getClientSessionId, rotateClientSessionId, uploadAnalysis } from "@/lib/api";

describe("P0 guest session isolation and request resiliency", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    document.cookie = "medlens_guest_session=; Max-Age=0; Path=/";
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("generates a unique sess_ token instead of default-session and rotates cleanly", () => {
    localStorage.setItem("medlens_session_id", "default-session");
    const first = getClientSessionId();
    expect(first).toMatch(/^sess_[a-f0-9]{32}$/i);
    expect(first).not.toBe("default-session");
    expect(getClientSessionId()).toBe(first);

    const rotated = rotateClientSessionId();
    expect(rotated).toMatch(/^sess_[a-f0-9]{32}$/i);
    expect(rotated).not.toBe(first);
  });

  it("falls back cleanly to cookie/memory when localStorage throws", () => {
    const getSpy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("QuotaExceeded");
    });
    const setSpy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceeded");
    });

    const tokenA = getClientSessionId();
    const tokenB = getClientSessionId();
    expect(tokenA).toMatch(/^sess_/);
    expect(tokenB).toBe(tokenA);

    getSpy.mockRestore();
    setSpy.mockRestore();
  });

  it("returns ERR_OFFLINE immediately when navigator.onLine is false", async () => {
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const res = await getAnalyses();
    expect(res.data).toBeNull();
    expect(res.error?.error_code).toBe("ERR_OFFLINE");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("distinguishes ERR_ABORTED from ERR_TIMEOUT and ERR_NETWORK", async () => {
    const controller = new AbortController();
    controller.abort();
    const aborted = await getAnalyses(10, controller.signal);
    expect(aborted.error?.error_code).toBe("ERR_ABORTED");

    vi.useFakeTimers();
    vi.spyOn(globalThis, "fetch").mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        })
    );

    const file = new File(["img"], "strip.jpg", { type: "image/jpeg" });
    const pendingUpload = uploadAnalysis(file, undefined, { timeoutMs: 25 });
    await vi.advanceTimersByTimeAsync(30);
    const timedOut = await pendingUpload;
    expect(timedOut.error?.error_code).toBe("ERR_TIMEOUT");
  });
});
