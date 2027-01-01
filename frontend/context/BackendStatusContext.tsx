"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { pingBackendHealth } from "@/lib/api";

export type BackendStatus = "checking" | "waking" | "ready" | "timeout" | "offline";

export const BACKEND_WARM_THRESHOLD_MS = 2_500;
export const BACKEND_RETRY_DELAY_MS = 2_500;
export const BACKEND_TIMEOUT_MS = 90_000;
export const BACKEND_READY_FLASH_MS = 3_000;
const TICK_INTERVAL_MS = 250;
const ASYMPTOTE_TAU_MS = 35_000;

export function computeWakeProgress(elapsedMs: number): number {
  if (elapsedMs <= 0) return 0;
  return Math.min(95, (1 - Math.exp(-elapsedMs / ASYMPTOTE_TAU_MS)) * 100);
}

interface BackendStatusContextValue {
  status: BackendStatus;
  elapsedSeconds: number;
  progress: number;
  bannerVisible: boolean;
  dismiss: () => void;
  retry: () => void;
}

const BackendStatusContext = createContext<BackendStatusContextValue | undefined>(undefined);

function isNavigatorOnline(): boolean {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

export function BackendStatusProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<BackendStatus>("checking");
  const [elapsedMs, setElapsedMs] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const [showReadyFlash, setShowReadyFlash] = useState(false);

  const cycleIdRef = useRef(0);
  const startedAtRef = useRef(0);
  const statusRef = useRef<BackendStatus>("checking");
  const dismissedRef = useRef(false);
  const wakingShownRef = useRef(false);

  const warmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timeoutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const readyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tickIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearTimers = useCallback(() => {
    if (warmTimerRef.current !== null) {
      clearTimeout(warmTimerRef.current);
      warmTimerRef.current = null;
    }
    if (timeoutTimerRef.current !== null) {
      clearTimeout(timeoutTimerRef.current);
      timeoutTimerRef.current = null;
    }
    if (retryTimerRef.current !== null) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    if (readyTimerRef.current !== null) {
      clearTimeout(readyTimerRef.current);
      readyTimerRef.current = null;
    }
    if (tickIntervalRef.current !== null) {
      clearInterval(tickIntervalRef.current);
      tickIntervalRef.current = null;
    }
  }, []);

  const setStatusTracked = useCallback((next: BackendStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const startCycle = useCallback(() => {
    clearTimers();
    const cycleId = cycleIdRef.current + 1;
    cycleIdRef.current = cycleId;

    dismissedRef.current = false;
    wakingShownRef.current = false;
    setDismissed(false);
    setShowReadyFlash(false);

    if (!isNavigatorOnline()) {
      setElapsedMs(0);
      setStatusTracked("offline");
      return;
    }

    const now = Date.now();
    startedAtRef.current = now;
    setElapsedMs(0);
    setStatusTracked("checking");

    const triggerTimeout = () => {
      if (cycleIdRef.current !== cycleId) return;
      clearTimers();
      cycleIdRef.current += 1;
      setElapsedMs(BACKEND_TIMEOUT_MS);
      // Always surface the timeout banner even if the user dismissed the waking banner.
      dismissedRef.current = false;
      setDismissed(false);
      setShowReadyFlash(false);
      setStatusTracked("timeout");
    };

    warmTimerRef.current = setTimeout(() => {
      if (cycleIdRef.current !== cycleId) return;
      if (statusRef.current === "checking") {
        wakingShownRef.current = true;
        setStatusTracked("waking");
      }
    }, BACKEND_WARM_THRESHOLD_MS);

    timeoutTimerRef.current = setTimeout(triggerTimeout, BACKEND_TIMEOUT_MS);

    tickIntervalRef.current = setInterval(() => {
      if (cycleIdRef.current !== cycleId) return;
      const elapsed = Math.min(BACKEND_TIMEOUT_MS, Date.now() - startedAtRef.current);
      setElapsedMs(elapsed);
    }, TICK_INTERVAL_MS);

    const attemptPing = async () => {
      if (cycleIdRef.current !== cycleId) return;

      if (!isNavigatorOnline()) {
        clearTimers();
        cycleIdRef.current += 1;
        setStatusTracked("offline");
        return;
      }

      const healthy = await pingBackendHealth();
      if (cycleIdRef.current !== cycleId) return;

      if (healthy) {
        clearTimers();
        const shouldFlash = wakingShownRef.current && !dismissedRef.current;
        setStatusTracked("ready");
        if (shouldFlash) {
          setShowReadyFlash(true);
          readyTimerRef.current = setTimeout(() => {
            if (cycleIdRef.current !== cycleId) return;
            setShowReadyFlash(false);
            readyTimerRef.current = null;
          }, BACKEND_READY_FLASH_MS);
        } else {
          setShowReadyFlash(false);
        }
        return;
      }

      const elapsed = Date.now() - startedAtRef.current;
      const remaining = BACKEND_TIMEOUT_MS - elapsed;
      if (remaining <= 0) {
        triggerTimeout();
        return;
      }

      retryTimerRef.current = setTimeout(() => {
        retryTimerRef.current = null;
        void attemptPing();
      }, Math.min(BACKEND_RETRY_DELAY_MS, remaining));
    };

    void attemptPing();
  }, [clearTimers, setStatusTracked]);

  useEffect(() => {
    const initTimer = setTimeout(() => {
      startCycle();
    }, 0);

    const handleOffline = () => {
      clearTimers();
      cycleIdRef.current += 1;
      setShowReadyFlash(false);
      setStatusTracked("offline");
    };

    const handleOnline = () => {
      if (statusRef.current === "offline") {
        startCycle();
      }
    };

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);

    return () => {
      clearTimeout(initTimer);
      clearTimers();
      cycleIdRef.current += 1;
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, [clearTimers, setStatusTracked, startCycle]);

  const dismiss = useCallback(() => {
    dismissedRef.current = true;
    setDismissed(true);
    setShowReadyFlash(false);
  }, []);

  const retry = useCallback(() => {
    startCycle();
  }, [startCycle]);

  const elapsedSeconds = Math.floor(elapsedMs / 1000);
  const progress = status === "ready" ? 100 : computeWakeProgress(elapsedMs);

  const bannerVisible =
    (status === "waking" && !dismissed) ||
    (status === "ready" && showReadyFlash) ||
    status === "timeout";

  const value = useMemo<BackendStatusContextValue>(
    () => ({
      status,
      elapsedSeconds,
      progress,
      bannerVisible,
      dismiss,
      retry,
    }),
    [status, elapsedSeconds, progress, bannerVisible, dismiss, retry]
  );

  return (
    <BackendStatusContext.Provider value={value}>
      {children}
    </BackendStatusContext.Provider>
  );
}

export function useBackendStatus(): BackendStatusContextValue {
  const ctx = useContext(BackendStatusContext);
  if (!ctx) {
    throw new Error("useBackendStatus must be used within a BackendStatusProvider");
  }
  return ctx;
}
