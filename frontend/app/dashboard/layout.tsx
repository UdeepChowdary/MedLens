"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { IcoScan } from "@/components/Icons";
import { Logo } from "@/components/Logo";
import { useAuth } from "@/context/AuthContext";
import BackendStatusBanner from "@/components/BackendStatusBanner";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const IcoDashboard = ({ size = 24, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="3" width="7" height="9" rx="1" />
    <rect x="14" y="3" width="7" height="5" rx="1" />
    <rect x="14" y="12" width="7" height="9" rx="1" />
    <rect x="3" y="16" width="7" height="5" rx="1" />
  </svg>
);

const IcoHistory = ({ size = 24, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
  </svg>
);

const IcoProfile = ({ size = 24, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" />
    <circle cx="12" cy="7" r="4" />
  </svg>
);

const IcoLogout = ({ size = 24, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" />
    <polyline points="16 17 21 12 16 7" />
    <line x1="21" y1="12" x2="9" y2="12" />
  </svg>
);

const IcoCompare = ({ size = 24, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <line x1="8" y1="6" x2="21" y2="6" />
    <line x1="8" y1="12" x2="21" y2="12" />
    <line x1="8" y1="18" x2="21" y2="18" />
    <line x1="3" y1="6" x2="3.01" y2="6" />
    <line x1="3" y1="12" x2="3.01" y2="12" />
    <line x1="3" y1="18" x2="3.01" y2="18" />
  </svg>
);

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, logout } = useAuth();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [showInstallHint, setShowInstallHint] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (typeof window !== "undefined") {
        const isStandaloneMode =
          window.matchMedia("(display-mode: standalone)").matches ||
          (window.navigator as unknown as { standalone?: boolean }).standalone === true;
        setIsStandalone(isStandaloneMode);
      }
    }, 0);

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handler);

    return () => {
      clearTimeout(timer);
      window.removeEventListener("beforeinstallprompt", handler);
    };
  }, []);

  const handleTriggerInstall = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === "accepted") {
        setDeferredPrompt(null);
      }
    } else {
      setShowInstallHint((prev) => !prev);
    }
  };

  useEffect(() => {
    if (!loading && !user) {
      router.replace(`/login?redirect=${encodeURIComponent(pathname)}`);
    }
  }, [loading, user, router, pathname]);

  const handleLogout = async () => {
    await logout();
    router.push("/login");
  };

  const navItems = [
    { name: "Overview", href: "/dashboard", icon: IcoDashboard },
    { name: "Scan New", href: "/dashboard/scan", icon: IcoScan },
    { name: "History", href: "/dashboard/history", icon: IcoHistory },
    { name: "Compare by Disease", href: "/dashboard/compare", icon: IcoCompare },
    { name: "Profile", href: "/dashboard/profile", icon: IcoProfile },
  ];

  if (loading || !user) {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "var(--surface)",
          gap: "16px",
        }}
      >
        <Logo />
        <div style={{ display: "flex", alignItems: "center", gap: "10px", color: "var(--text-secondary)", fontSize: "14px" }}>
          <div
            style={{
              width: "18px",
              height: "18px",
              border: "2px solid var(--border)",
              borderTopColor: "var(--blue)",
              borderRadius: "50%",
              animation: "spin 0.8s linear infinite",
            }}
          />
          <span>Verifying session...</span>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", minHeight: "100vh", backgroundColor: "var(--surface)" }}>
      {/* Sidebar - Desktop */}
      <aside
        style={{
          width: "260px",
          backgroundColor: "var(--card-bg)",
          borderRight: "1px solid var(--border)",
          display: "flex",
          flexDirection: "column",
          position: "sticky",
          top: 0,
          height: "100vh",
        }}
        className="desktop-only"
      >
        <div style={{ padding: "22px 28px", borderBottom: "1px solid var(--border)" }}>
          <Logo href="/dashboard" />
        </div>

        <nav aria-label="Dashboard navigation" style={{ flex: 1, padding: "20px 16px", display: "flex", flexDirection: "column", gap: "6px" }}>
          {navItems.map((item) => {
            const isActive = pathname === item.href || (item.href !== "/dashboard" && pathname.startsWith(item.href));
            return (
              <Link
                key={item.name}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                style={{ textDecoration: "none" }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "12px",
                    padding: "11px 14px",
                    borderRadius: "10px",
                    backgroundColor: isActive ? "var(--blue-dim)" : "transparent",
                    border: isActive ? "1px solid var(--blue-border)" : "1px solid transparent",
                    color: isActive ? "var(--blue)" : "var(--text-secondary)",
                    fontWeight: isActive ? 600 : 500,
                    fontSize: "14.5px",
                  }}
                >
                  <item.icon size={19} color={isActive ? "var(--blue)" : "var(--text-secondary)"} />
                  <span>{item.name}</span>
                </div>
              </Link>
            );
          })}
        </nav>

        <div style={{ padding: "18px 16px 56px", borderTop: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: "10px" }}>
          {!isStandalone && (
            <div>
              <button
                type="button"
                onClick={() => void handleTriggerInstall()}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "8px",
                  padding: "9px 12px",
                  borderRadius: "8px",
                  backgroundColor: "var(--surface-blue)",
                  border: "1px solid var(--blue-border)",
                  color: "var(--blue)",
                  fontSize: "12.5px",
                  fontWeight: 600,
                  cursor: "pointer",
                  width: "100%",
                }}
              >
                <span>Install Mobile App</span>
              </button>
              {showInstallHint && (
                <p style={{ fontSize: "11.5px", color: "var(--text-secondary)", marginTop: "6px", lineHeight: 1.45 }}>
                  Use your browser menu &rarr; <strong>Install App</strong> or <strong>Add to Home Screen</strong>.
                </p>
              )}
            </div>
          )}

          <Link href="/dashboard/profile" style={{ textDecoration: "none" }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                padding: "8px 10px",
                borderRadius: "8px",
                backgroundColor: "var(--surface)",
                border: "1px solid var(--border)",
              }}
            >
              <div
                style={{
                  width: "34px",
                  height: "34px",
                  borderRadius: "50%",
                  backgroundColor: "var(--blue)",
                  color: "#ffffff",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontWeight: 600,
                  fontSize: "14px",
                  overflow: "hidden",
                  flexShrink: 0,
                }}
              >
                {user?.photoURL ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={user.photoURL} alt="Profile avatar" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                ) : (
                  (user?.displayName?.[0] || user?.email?.[0] || "U").toUpperCase()
                )}
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: "13px", fontWeight: 600, color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {user?.displayName || (user?.email ? user.email.split("@")[0] : "User")}
                </div>
                <div style={{ fontSize: "11px", color: "var(--text-secondary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {user?.email || "Active User"}
                </div>
              </div>
            </div>
          </Link>

          <button
            type="button"
            onClick={() => void handleLogout()}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              padding: "10px 12px",
              borderRadius: "8px",
              color: "var(--text-secondary)",
              fontWeight: 500,
              cursor: "pointer",
              border: "none",
              backgroundColor: "transparent",
              width: "100%",
              fontSize: "14px",
              textAlign: "left",
            }}
          >
            <IcoLogout size={18} />
            <span>Log out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
        {/* Mobile Header Wrapper (relative so dropdown anchors cleanly at top: 100%) */}
        <div className="mobile-only" style={{ position: "sticky", top: 0, zIndex: 40, flexDirection: "column" }}>
          <header
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "12px 20px",
              backgroundColor: "var(--card-bg)",
              borderBottom: "1px solid var(--border)",
              width: "100%",
            }}
          >
            <Logo href="/dashboard" height={34} />
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              aria-expanded={isMobileMenuOpen}
              aria-label={isMobileMenuOpen ? "Close dashboard menu" : "Open dashboard menu"}
              style={{
                background: "none",
                border: "1px solid var(--border)",
                borderRadius: "8px",
                cursor: "pointer",
                padding: "7px",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--text-primary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>
          </header>

          {isMobileMenuOpen && (
            <div
              style={{
                position: "absolute",
                top: "100%",
                left: 0,
                right: 0,
                backgroundColor: "var(--card-bg)",
                borderBottom: "1px solid var(--border)",
                zIndex: 35,
                boxShadow: "var(--shadow-md)",
              }}
            >
              <nav aria-label="Mobile dashboard navigation" style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: "6px" }}>
                {navItems.map((item) => {
                  const isActive = pathname === item.href || (item.href !== "/dashboard" && pathname.startsWith(item.href));
                  return (
                    <Link
                      key={item.name}
                      href={item.href}
                      style={{ textDecoration: "none" }}
                      onClick={() => setIsMobileMenuOpen(false)}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "12px",
                          padding: "11px 14px",
                          borderRadius: "8px",
                          backgroundColor: isActive ? "var(--blue-dim)" : "transparent",
                          color: isActive ? "var(--blue)" : "var(--text-secondary)",
                          fontWeight: isActive ? 600 : 500,
                        }}
                      >
                        <item.icon size={20} color={isActive ? "var(--blue)" : "var(--text-secondary)"} />
                        <span>{item.name}</span>
                      </div>
                    </Link>
                  );
                })}

                <button
                  type="button"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    void handleLogout();
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "12px",
                    padding: "11px 14px",
                    borderRadius: "8px",
                    color: "var(--text-secondary)",
                    fontWeight: 500,
                    border: "none",
                    backgroundColor: "transparent",
                    width: "100%",
                    textAlign: "left",
                    fontSize: "15px",
                    cursor: "pointer",
                  }}
                >
                  <IcoLogout size={20} />
                  <span>Log out</span>
                </button>
              </nav>
            </div>
          )}
        </div>

        {/* Backend Cold-Start Wake-Up Status Banner */}
        <BackendStatusBanner />

        {/* Page Content */}
        <main id="main-content" tabIndex={-1} style={{ flex: 1, overflowY: "auto", overflowX: "hidden" }}>
          {children}
        </main>
      </div>
    </div>
  );
}
