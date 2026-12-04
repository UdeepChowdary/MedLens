import type { AnalysisResponse, InteractionRecord } from "@/lib/api";
import type { DuplicateTherapyWarning } from "@/lib/medications";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function toFileSlug(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "medicine";
}

export interface ReportExportContext {
  allergyMatches?: { ingredient: string; allergy: string }[];
  duplicateSalts?: DuplicateTherapyWarning[];
  medInteractions?: InteractionRecord[];
}

export function buildStructuredReportHtml(
  report: AnalysisResponse,
  ctx: ReportExportContext = {}
): string {
  const allergyMatches = ctx.allergyMatches ?? [];
  const duplicateSalts = ctx.duplicateSalts ?? [];
  const medInteractions = ctx.medInteractions ?? [];

  const title = escapeHtml(report.product.detected_name);
  const manufacturer = escapeHtml(report.product.manufacturer || "Unknown Manufacturer");
  const dosageForm = escapeHtml(report.product.dosage_form || "Unspecified");
  const statusLabel = escapeHtml(report.status.replace(/_/g, " ").toUpperCase());
  const confidencePct = Math.round((report.confidence.identity_confidence || 0) * 100);
  const generatedAt = escapeHtml(new Date().toISOString());

  const activeRows = report.active_ingredients
    .map(
      (ing) => `
      <tr>
        <td><strong>${escapeHtml(ing.canonical_name)}</strong><br/><span class="muted">${escapeHtml(ing.raw_label_text)}</span></td>
        <td>${escapeHtml(ing.strength.raw_text || "Not specified")}</td>
        <td>${escapeHtml(ing.role)}</td>
        <td>${Math.round((ing.confidence || 0) * 100)}%</td>
        <td>${escapeHtml(ing.therapeutic_purpose || ing.explanation || "Active constituent")}</td>
      </tr>`
    )
    .join("");

  const renderListSection = (heading: string, items: string[]) => {
    if (!items || items.length === 0) return "";
    return `
      <div class="subblock">
        <h3>${escapeHtml(heading)}</h3>
        <ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
      </div>`;
  };

  const alertsHtml =
    allergyMatches.length > 0 || duplicateSalts.length > 0 || medInteractions.length > 0
      ? `<section class="card alert">
          <h2>Personal Safety &amp; Interaction Alerts</h2>
          <ul>
            ${allergyMatches
              .map(
                (m) =>
                  `<li><strong>Allergy Conflict (${escapeHtml(m.allergy)}):</strong> Matches <em>${escapeHtml(m.ingredient)}</em>.</li>`
              )
              .join("")}
            ${duplicateSalts
              .map(
                (d) =>
                  `<li><strong>Duplicate Active Salt (${escapeHtml(d.salt)}):</strong> Found in ${escapeHtml(d.medications.join(" and "))}.</li>`
              )
              .join("")}
            ${medInteractions
              .map(
                (i) =>
                  `<li><strong>${escapeHtml(i.ingredient_a)} + ${escapeHtml(i.ingredient_b)} (${escapeHtml(i.severity)}):</strong> ${escapeHtml(i.clinical_effect)}</li>`
              )
              .join("")}
          </ul>
        </section>`
      : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>MedLens Report — ${title}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; background: #f8fafc; margin: 0; padding: 24px; line-height: 1.55; }
    .container { max-width: 860px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
    .card { background: #ffffff; border: 1px solid #cbd5e1; border-radius: 12px; padding: 20px 24px; }
    .alert { background: #fef2f2; border-color: #fca5a5; }
    h1 { margin: 0 0 6px; font-size: 24px; }
    h2 { margin: 0 0 12px; font-size: 17px; color: #0f172a; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; }
    h3 { margin: 12px 0 6px; font-size: 13px; text-transform: uppercase; letter-spacing: 0.04em; color: #475569; }
    .meta { display: flex; flex-wrap: wrap; gap: 10px 20px; font-size: 13.5px; color: #475569; }
    .badge { display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; background: #e0f2fe; color: #0369a1; }
    table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
    th, td { text-align: left; padding: 10px 8px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
    th { font-size: 12px; text-transform: uppercase; color: #475569; background: #f1f5f9; }
    ul { margin: 6px 0 0; padding-left: 20px; }
    li { margin-bottom: 4px; font-size: 14px; }
    .muted { color: #64748b; font-size: 12px; }
    .digest { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11.5px; color: #475569; word-break: break-all; }
  </style>
</head>
<body>
  <div class="container">
    <section class="card">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
        <div>
          <h1>${title}</h1>
          <div class="meta">
            <span><strong>Manufacturer:</strong> ${manufacturer}</span>
            <span><strong>Form:</strong> ${dosageForm}</span>
            <span><strong>Confidence:</strong> ${confidencePct}%</span>
          </div>
        </div>
        <span class="badge">${statusLabel}</span>
      </div>
      ${
        report.batch_number || report.expiry_date || report.regulatory_schedule
          ? `<div class="meta" style="margin-top:10px;">
              ${report.batch_number ? `<span><strong>Batch:</strong> ${escapeHtml(report.batch_number)}</span>` : ""}
              ${report.expiry_date ? `<span><strong>Expiry:</strong> ${escapeHtml(report.expiry_date)}</span>` : ""}
              ${report.regulatory_schedule ? `<span><strong>Schedule:</strong> ${escapeHtml(report.regulatory_schedule)}</span>` : ""}
            </div>`
          : ""
      }
    </section>

    ${alertsHtml}

    <section class="card">
      <h2>Active Pharmaceutical Ingredients (${report.active_ingredients.length})</h2>
      ${
        report.active_ingredients.length > 0
          ? `<table>
              <thead>
                <tr><th>Salt</th><th>Strength</th><th>Role</th><th>Confidence</th><th>Clinical Purpose</th></tr>
              </thead>
              <tbody>${activeRows}</tbody>
            </table>`
          : `<p class="muted">No active pharmaceutical salts were extracted.</p>`
      }
    </section>

    <section class="card">
      <h2>Clinical Usage &amp; Safety Profile</h2>
      ${
        report.safety_profile.purpose_summary
          ? `<div class="subblock"><h3>What This Medicine Is Used For</h3><p>${escapeHtml(report.safety_profile.purpose_summary)}</p></div>`
          : ""
      }
      ${renderListSection("Do Not Use If (Contraindications)", report.safety_profile.contraindications)}
      ${renderListSection("Key Precautions", report.safety_profile.precautions)}
      ${renderListSection("Possible Side Effects", report.safety_profile.adverse_effects)}
    </section>

    ${
      report.uncertainties?.length || report.limitations?.length
        ? `<section class="card">
            ${renderListSection("Items to Double-Check on Physical Packaging", report.uncertainties || [])}
            ${renderListSection("Informational Boundaries", report.limitations || [])}
          </section>`
        : ""
    }

    <section class="card">
      <div class="meta"><span><strong>Generated:</strong> ${generatedAt}</span></div>
      <div class="digest" style="margin-top:6px;">Verification Digest: ${escapeHtml(report.audit_hash)}</div>
    </section>
  </div>
</body>
</html>`;
}

export function downloadStructuredReport(
  report: AnalysisResponse,
  ctx: ReportExportContext = {}
): void {
  const html = buildStructuredReportHtml(report, ctx);
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `medlens-${toFileSlug(report.product.detected_name)}-report.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
