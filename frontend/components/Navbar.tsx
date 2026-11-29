"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { Logo } from "./Logo";
import { IcoArrow, IcoClose, IcoMenu } from "./Icons";
import { useAuth } from "@/context/AuthContext";

export const Navbar = () => {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user } = useAuth();

  useEffect(() => {
    const fn = () => setScrolled(window.scrollY > 20);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("scroll", fn);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", fn);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const links = [
    { label: "Home", href: "/" },
    { label: "Sample Report", href: "/demo" },
    { label: "How it Works", href: "/#how-it-works" },
    { label: "Brand Comparison", href: "/#brand-comparison" },
    { label: "FAQs", href: "/#faqs" },
  ];

  const scannerHref = user ? "/dashboard/scan" : "/login?redirect=/dashboard/scan";

  return (
    <nav className={`navbar ${scrolled ? "scrolled" : ""}`} aria-label="Main navigation">
      <div className="container" style={{ height: 68, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
        <Logo />

        {/* Desktop links (hidden on mobile via Tailwind class without inline display override) */}
        <div className="hidden md:flex items-center gap-1">
          {links.map((l) => (
            <Link
              key={l.label}
              href={l.href}
              style={{
                fontFamily: "var(--font-heading)",
                fontSize: 14,
                fontWeight: 500,
                color: "var(--text-secondary)",
                textDecoration: "none",
                padding: "7px 14px",
                borderRadius: 8,
                transition: "color 0.15s ease, background-color 0.15s ease",
              }}
              onMouseEnter={(e) => {
                const el = e.currentTarget as HTMLElement;
                el.style.color = "var(--blue)";
                el.style.background = "var(--blue-dim)";
              }}
              onMouseLeave={(e) => {
                const el = e.currentTarget as HTMLElement;
                el.style.color = "var(--text-secondary)";
                el.style.background = "transparent";
              }}
            >
              {l.label}
            </Link>
          ))}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {user ? (
            <Link
              href="/dashboard"
              className="hidden sm:inline-flex"
              style={{
                fontSize: 13.5,
                fontWeight: 600,
                color: "var(--text-primary)",
                textDecoration: "none",
                padding: "8px 14px",
                borderRadius: 8,
                border: "1px solid var(--border)",
                background: "var(--card-bg)",
              }}
            >
              Dashboard
            </Link>
          ) : (
            <Link
              href="/login"
              className="hidden sm:inline-flex"
              style={{
                fontSize: 13.5,
                fontWeight: 600,
                color: "var(--text-secondary)",
                textDecoration: "none",
                padding: "8px 12px",
              }}
            >
              Sign in
            </Link>
          )}

          <Link
            href={scannerHref}
            className="btn-primary hidden md:inline-flex"
            style={{ padding: "9px 18px", fontSize: 13.5, textDecoration: "none" }}
          >
            Launch Scanner <IcoArrow size={14} />
          </Link>

          <button
            type="button"
            className="md:hidden"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
            style={{
              background: "none",
              border: "1px solid var(--border)",
              borderRadius: 8,
              padding: "7px",
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {mobileOpen ? <IcoClose /> : <IcoMenu />}
          </button>
        </div>
      </div>

      {/* Mobile Menu Drawer */}
      {mobileOpen && (
        <div
          className="md:hidden"
          style={{
            backgroundColor: "var(--card-bg)",
            borderTop: "1px solid var(--border)",
            borderBottom: "1px solid var(--border)",
            padding: "16px 24px 20px",
            display: "flex",
            flexDirection: "column",
            gap: 8,
            boxShadow: "var(--shadow-md)",
          }}
        >
          {links.map((l) => (
            <Link
              key={l.label}
              href={l.href}
              onClick={() => setMobileOpen(false)}
              style={{
                padding: "10px 12px",
                borderRadius: 8,
                fontSize: 15,
                fontWeight: 600,
                color: "var(--text-primary)",
                textDecoration: "none",
              }}
            >
              {l.label}
            </Link>
          ))}
          <div style={{ display: "flex", gap: 10, marginTop: 8, paddingTop: 12, borderTop: "1px solid var(--border)" }}>
            <Link
              href={user ? "/dashboard" : "/login"}
              onClick={() => setMobileOpen(false)}
              className="btn-secondary"
              style={{ flex: 1, padding: "10px 14px", fontSize: 14, textDecoration: "none" }}
            >
              {user ? "Dashboard" : "Sign in"}
            </Link>
            <Link
              href={scannerHref}
              onClick={() => setMobileOpen(false)}
              className="btn-primary"
              style={{ flex: 1, padding: "10px 14px", fontSize: 14, textDecoration: "none" }}
            >
              Scanner
            </Link>
          </div>
        </div>
      )}
    </nav>
  );
};
