import React from "react";
import { IcoHelpCircle } from "./Icons";

export const ProblemSection = () => (
  <section style={{ padding: "80px 0", background: "var(--bg)", borderTop: "1px solid var(--border)" }}>
    <div className="container">
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 48, alignItems: "center" }}>
        {/* Left Column: Context & Pain Points */}
        <div>
          <h2
            style={{
              fontFamily: "var(--font-heading)",
              fontSize: "clamp(26px, 3.5vw, 40px)",
              fontWeight: 800,
              letterSpacing: "-0.02em",
              marginBottom: 16,
              color: "var(--text-primary)",
            }}
          >
            Medicine packaging is built for chemists, not patients.
          </h2>
          <p style={{ fontFamily: "var(--font-body)", fontSize: 15.5, color: "var(--text-secondary)", lineHeight: 1.75, marginBottom: 22 }}>
            Blister packs are dense with chemical salt ratios, pharmacopeia abbreviations, excipients, and Schedule H warnings that make it hard to know what is actually inside your tablet.
          </p>

          {/* Pain Point Questions */}
          <div style={{ padding: "18px 20px", borderRadius: 12, background: "var(--surface-alt)", border: "1px solid var(--border)", marginBottom: 22 }}>
            <div style={{ width: 32, height: 32, borderRadius: "50%", background: "var(--blue-dim)", border: "1.5px solid var(--blue-border)", display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 12 }}>
              <IcoHelpCircle size={16} color="var(--blue)" />
            </div>
            {[
              '"What is the active therapeutic chemical vs. inactive binder?"',
              '"Is this substitute brand the exact same salt as my prescription?"',
              '"Does this antibiotic contain Penicillin or conflict with my allergies?"',
            ].map((q) => (
              <div key={q} style={{ display: "flex", gap: 8, marginBottom: 8 }}>
                <span style={{ color: "var(--blue)", fontSize: 14, flexShrink: 0 }}>•</span>
                <span style={{ fontFamily: "var(--font-body)", fontSize: 13.5, color: "var(--text-secondary)", lineHeight: 1.5 }}>{q}</span>
              </div>
            ))}
          </div>

          {/* Tag Pills */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {["Chemical INN Salts", "Dosage Ratios", "Excipients q.s.", "Schedule H Warnings", "Bioequivalence"].map((tag) => (
              <span
                key={tag}
                style={{
                  padding: "5px 12px",
                  borderRadius: 6,
                  border: "1px solid var(--border)",
                  fontFamily: "var(--font-mono)",
                  fontSize: 11.5,
                  color: "var(--text-secondary)",
                  background: "var(--card-bg)",
                }}
              >
                {tag}
              </span>
            ))}
          </div>
        </div>

        {/* Right Column: Authentic Prescription Blister Strip */}
        <div style={{ position: "relative", display: "flex", justifyContent: "center", alignItems: "center" }}>
          <div
            style={{
              borderRadius: 18,
              overflow: "hidden",
              border: "1px solid var(--border)",
              boxShadow: "var(--shadow-lg)",
              background: "var(--card-bg)",
              maxWidth: 430,
              width: "100%",
            }}
          >
            <div style={{ display: "flex", justifyContent: "center", alignItems: "center", background: "var(--surface)", padding: "14px" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/samples/augmentin_625.jpg"
                alt="Augmentin 625 Duo prescription blister strip showing dual-salt composition and Schedule H warnings"
                style={{
                  maxHeight: 280,
                  width: "100%",
                  borderRadius: 10,
                  display: "block",
                  objectFit: "cover",
                }}
              />
            </div>
            <div style={{ padding: "16px 18px", background: "var(--surface-alt)", borderTop: "1px solid var(--border)" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                <div>
                  <div style={{ fontFamily: "var(--font-heading)", fontSize: 14, fontWeight: 700, color: "var(--text-primary)" }}>
                    Augmentin 625 Duo (Blister Strip)
                  </div>
                  <div style={{ fontFamily: "var(--font-body)", fontSize: 12, color: "var(--text-secondary)" }}>
                    Amoxicillin 500 mg + Clavulanic Acid 125 mg
                  </div>
                </div>
                <span style={{ padding: "4px 10px", borderRadius: 6, background: "var(--red-dim)", border: "1px solid var(--border-red)", color: "var(--red)", fontSize: 11, fontWeight: 700, fontFamily: "var(--font-mono)" }}>
                  Penicillin Class
                </span>
              </div>

              <div className="schedule-h-box" style={{ marginBottom: 0 }}>
                <div className="schedule-h-title">Schedule H Prescription Drug — Caution</div>
                <div className="schedule-h-text">
                  Not to be sold by retail without the prescription of a Registered Medical Practitioner.
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
);
