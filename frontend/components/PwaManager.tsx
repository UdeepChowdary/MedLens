"use client";

import React, { useState, useEffect, useRef } from "react";
import Image from "next/image";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export default function PwaManager() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const [isDismissed, setIsDismissed] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [showOnlineToast, setShowOnlineToast] = useState(false);
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const isRefreshingRef = useRef(false);

  useEffect(() => {
    let registration: ServiceWorkerRegistration | undefined;

    const handleControllerChange = () => {
      if (isRefreshingRef.current) {
        window.location.reload();
      }
    };

    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("controllerchange", handleControllerChange);
      navigator.serviceWorker
        .register("/sw.js")
        .then((reg) => {
          registration = reg;
          if (reg.waiting && navigator.serviceWorker.controller) {
            setWaitingWorker(reg.waiting);
          }
          reg.addEventListener("updatefound", () => {
            const nextWorker = reg.installing;
            if (!nextWorker) return;
            nextWorker.addEventListener("statechange", () => {
              if (nextWorker.state === "installed" && navigator.serviceWorker.controller) {
                setWaitingWorker(nextWorker);
              }
            });
          });
        })
        .catch((err) => {
          console.warn("[MedLens PWA] Service Worker registration failed:", err);
        });
    }

    const initTimer = setTimeout(() => {
      const isStandaloneMode =
        window.matchMedia("(display-mode: standalone)").matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true;
      setIsStandalone(isStandaloneMode);

      const userAgent = window.navigator.userAgent.toLowerCase();
      const isIosDevice = /iphone|ipad|ipod/.test(userAgent) && !(window as unknown as { MSStream?: unknown }).MSStream;
      setIsIos(isIosDevice);

      const dismissedTime = localStorage.getItem("medlens_pwa_dismissed");
      if (dismissedTime) {
        const pastTime = parseInt(dismissedTime, 10);
        if (Date.now() - pastTime < 2 * 24 * 60 * 60 * 1000) {
          setIsDismissed(true);
        }
      }

      if (!navigator.onLine) {
        setIsOffline(true);
      }
    }, 0);

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleOnline = () => {
      setIsOffline(false);
      setShowOnlineToast(true);
      setTimeout(() => setShowOnlineToast(false), 3500);
      void registration?.update();
    };
    const handleOffline = () => {
      setIsOffline(true);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      clearTimeout(initTimer);
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("controllerchange", handleControllerChange);
      }
    };
  }, []);

  const handleApplyUpdate = () => {
    if (!waitingWorker) return;
    isRefreshingRef.current = true;
    waitingWorker.postMessage({ type: "SKIP_WAITING" });
  };

  const handleInstallClick = async () => {
    if (isIos || !deferredPrompt) {
      setShowInstallGuide((prev) => !prev);
      return;
    }

    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") {
      setDeferredPrompt(null);
      setIsDismissed(true);
    }
  };

  const handleDismiss = () => {
    setIsDismissed(true);
    localStorage.setItem("medlens_pwa_dismissed", Date.now().toString());
  };

  const canShowPrompt = !isStandalone && !isDismissed && (deferredPrompt !== null || isIos);

  return (
    <>
      {isOffline && (
        <div
          role="status"
          className="print-hide"
          style={{
            position: "fixed",
            top: "12px",
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 9999,
            backgroundColor: "#0f172a",
            color: "#f8fafc",
            border: "1px solid #334155",
            padding: "8px 16px",
            borderRadius: "24px",
            fontSize: "13px",
            fontWeight: 600,
            display: "flex",
            alignItems: "center",
            gap: "8px",
            boxShadow: "0 10px 25px rgba(0,0,0,0.2)",
          }}
        >
          <span>Offline: MedLens is running in cached local mode.</span>
        </div>
      )}

      {showOnlineToast && (
        <div
          role="status"
          className="print-hide"
          style={{
            position: "fixed",
            top: "12px",
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 9999,
            backgroundColor: "#059669",
            color: "#ffffff",
            padding: "8px 16px",
            borderRadius: "24px",
            fontSize: "13px",
            fontWeight: 600,
            display: "flex",
            alignItems: "center",
            gap: "8px",
            boxShadow: "0 10px 25px rgba(0,0,0,0.15)",
          }}
        >
          <span>Connection restored. Live clinical sync active.</span>
        </div>
      )}

      {waitingWorker && (
        <div
          role="status"
          className="print-hide"
          style={{
            position: "fixed",
            top: isOffline || showOnlineToast ? "56px" : "12px",
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 9999,
            backgroundColor: "var(--blue)",
            color: "#ffffff",
            padding: "8px 14px",
            borderRadius: "24px",
            fontSize: "13px",
            fontWeight: 600,
            display: "flex",
            alignItems: "center",
            gap: "10px",
            boxShadow: "0 10px 25px rgba(0,0,0,0.2)",
          }}
        >
          <span>New MedLens update ready.</span>
          <button
            type="button"
            onClick={handleApplyUpdate}
            style={{
              backgroundColor: "#ffffff",
              color: "var(--blue)",
              border: "none",
              borderRadius: "14px",
              padding: "4px 10px",
              fontSize: "12px",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Reload
          </button>
        </div>
      )}

      {/* Floating PWA Install Banner (stacked at bottom-left, below accessibility dialog backdrop) */}
      {canShowPrompt && (
        <aside
          aria-label="Install MedLens application"
          className="print-hide"
          style={{
            position: "fixed",
            bottom: "20px",
            left: "20px",
            zIndex: 9975,
            maxWidth: "360px",
            width: "calc(100vw - 40px)",
            backgroundColor: "var(--card-bg)",
            border: "1px solid var(--border)",
            borderRadius: "16px",
            padding: "14px 16px",
            boxShadow: "var(--shadow-lg)",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
          }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "10px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              <div
                style={{
                  width: "40px",
                  height: "40px",
                  borderRadius: "10px",
                  backgroundColor: "#0f172a",
                  overflow: "hidden",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <Image
                  src="/icons/icon-192x192.png"
                  alt="MedLens App Icon"
                  width={40}
                  height={40}
                  style={{ objectFit: "cover" }}
                />
              </div>

              <div>
                <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                  <span style={{ fontSize: "14px", fontWeight: 700, color: "var(--text-primary)" }}>Install MedLens</span>
                  <span
                    style={{
                      fontSize: "10px",
                      fontWeight: 700,
                      backgroundColor: "var(--blue-dim)",
                      color: "var(--blue)",
                      padding: "1px 6px",
                      borderRadius: "8px",
                      border: "1px solid var(--blue-border)",
                    }}
                  >
                    App
                  </span>
                </div>
                <p style={{ fontSize: "12px", color: "var(--text-secondary)", margin: "2px 0 0 0", lineHeight: "1.3" }}>
                  Full-screen camera scanning &amp; offline monograph access.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Dismiss app installation prompt"
              style={{
                background: "none",
                border: "none",
                color: "var(--text-muted)",
                cursor: "pointer",
                minWidth: "44px",
                minHeight: "44px",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "16px",
                lineHeight: "1",
              }}
            >
              ✕
            </button>
          </div>

          <div style={{ display: "flex", gap: "8px", marginTop: "2px" }}>
            <button
              type="button"
              onClick={handleInstallClick}
              style={{
                flex: 1,
                backgroundColor: "var(--blue)",
                color: "#ffffff",
                border: "none",
                borderRadius: "8px",
                padding: "8px 14px",
                fontSize: "12.5px",
                fontWeight: 600,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "6px",
              }}
            >
              <span>{isIos ? "How to Install (iOS)" : "Install App"}</span>
            </button>

            <button
              type="button"
              onClick={handleDismiss}
              style={{
                backgroundColor: "var(--surface)",
                color: "var(--text-secondary)",
                border: "1px solid var(--border)",
                borderRadius: "8px",
                padding: "8px 12px",
                fontSize: "12px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Later
            </button>
          </div>

          {showInstallGuide && (
            <div
              style={{
                backgroundColor: "var(--surface)",
                border: "1px solid var(--border)",
                borderRadius: "10px",
                padding: "10px 12px",
                fontSize: "11.5px",
                color: "var(--text-secondary)",
                lineHeight: "1.5",
              }}
            >
              <div style={{ fontWeight: 700, color: "var(--text-primary)", marginBottom: "4px" }}>
                {isIos ? "Add to iPhone / iPad Home Screen:" : "Install from Browser Menu:"}
              </div>
              {isIos ? (
                <ol style={{ margin: 0, paddingLeft: "16px" }}>
                  <li>Tap the <strong>Share</strong> button in Safari&apos;s toolbar.</li>
                  <li>Choose <strong>&ldquo;Add to Home Screen&rdquo;</strong>.</li>
                  <li>Tap <strong>Add</strong> to launch MedLens standalone.</li>
                </ol>
              ) : (
                <p style={{ margin: 0 }}>
                  Open your browser menu and choose <strong>Install App</strong> or <strong>Add to Home Screen</strong>.
                </p>
              )}
            </div>
          )}
        </aside>
      )}
    </>
  );
}
