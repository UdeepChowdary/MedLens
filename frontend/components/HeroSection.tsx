"use client";

import React from "react";
import Link from "next/link";
import Image from "next/image";
import { IcoArrow, IcoInfo, IcoScan, IcoBrain, IcoShield } from "./Icons";
import { useAuth } from "@/context/AuthContext";

/* ============================================================
   HERO PLATFORM SHOWCASE
   Laptop and mobile device mockup showing MedLens app interface
   ============================================================ */
const HeroPhoneShowcase = () => {
  return (
    <div className="hero-showcase-inner">
      <Image
        src="/hero-showcase.webp"
        alt="MedLens Medicine Scanner and Web Platform"
        width={1200}
        height={800}
        priority
        fetchPriority="high"
        sizes="(max-width: 1024px) 100vw, 55vw"
        className="hero-showcase-img"
      />
    </div>
  );
};

/* ============================================================
   HERO SECTION
   ============================================================ */
export const HeroSection = () => {
  const { user } = useAuth();
  const scannerHref = user ? "/dashboard/scan" : "/login?redirect=/dashboard/scan";

  return (
    <section style={{ paddingTop: 104, paddingBottom: 72, position: "relative", overflow: "hidden", background: "var(--bg)", borderBottom: "1px solid var(--border)" }}>
      <div className="hero-container" style={{ position: "relative", zIndex: 1 }}>
        <div className="hero-grid">
          
          {/* Left Content Column */}
          <div style={{ maxWidth: 540 }}>
            {/* Precise Clinical H1 */}
            <h1
              style={{
                fontFamily: "var(--font-heading)",
                fontSize: "clamp(32px, 3.8vw, 48px)",
                fontWeight: 800,
                letterSpacing: "-0.03em",
                lineHeight: 1.15,
                marginBottom: 16,
                color: "var(--text-primary)",
              }}
            >
              Verify Active Pharmaceutical Salts &amp; Personal Safety
            </h1>

            <p style={{ fontFamily: "var(--font-body)", fontSize: 16, lineHeight: 1.7, color: "var(--text-secondary)", marginBottom: 28 }}>
              Extract active therapeutic chemicals, identify formulation binders, cross-reference official pharmacopeias, and check personal allergy and condition contraindications.
            </p>

            {/* 3-Pillar Technical Workflow */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(135px, 1fr))", gap: 10, marginBottom: 28 }}>
              {[
                { icon: <IcoScan size={18} color="var(--blue)" />, step: "1. Capture", desc: "Strip, carton, or vial" },
                { icon: <IcoBrain size={18} color="var(--blue)" />, step: "2. Normalize", desc: "Canonical INN salts" },
                { icon: <IcoShield size={18} color="var(--blue)" />, step: "3. Personalize", desc: "Allergies & conditions" },
              ].map((vp) => (
                <div
                  key={vp.step}
                  style={{
                    background: "var(--card-bg)",
                    border: "1px solid var(--border)",
                    borderRadius: 10,
                    padding: "12px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                    boxShadow: "var(--shadow-sm)",
                  }}
                >
                  <div
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 8,
                      background: "var(--blue-dim)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    {vp.icon}
                  </div>
                  <div>
                    <div style={{ fontFamily: "var(--font-heading)", fontSize: 13.5, fontWeight: 700, color: "var(--text-primary)", marginBottom: 2 }}>
                      {vp.step}
                    </div>
                    <div style={{ fontFamily: "var(--font-body)", fontSize: 11.5, color: "var(--text-secondary)", lineHeight: 1.35 }}>
                      {vp.desc}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Action CTAs */}
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 20 }}>
              <Link href={scannerHref} className="btn-primary" style={{ fontSize: 14.5, padding: "12px 24px", borderRadius: 8, textDecoration: "none" }}>
                Launch Scanner <IcoArrow />
              </Link>
              <Link href="/demo" className="btn-secondary" style={{ fontSize: 14.5, padding: "12px 22px", borderRadius: 8, textDecoration: "none" }}>
                View Sample Report
              </Link>
            </div>

            {/* Legal / Clinical Disclaimer */}
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 6 }}>
              <IcoInfo />
              <span style={{ fontFamily: "var(--font-body)", fontSize: 12, color: "var(--text-secondary)" }}>
                Informational tool: not a clinical diagnosis, medical prescription, or dosage recommendation.
              </span>
            </div>
          </div>

          {/* Right Platform Showcase */}
          <div className="hero-showcase-wrapper">
            <HeroPhoneShowcase />
          </div>
        </div>
      </div>
    </section>
  );
};
