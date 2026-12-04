import { jsPDF } from "jspdf";
import type { AnalysisResponse, InteractionRecord } from "@/lib/api";
import { simplifyClinicalItems, simplifyPurposeSummary } from "@/lib/clinicalSimplifier";
import type { DuplicateTherapyWarning } from "@/lib/medications";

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

/**
 * Generates a clean, patient-friendly PDF verification summary using jsPDF.
 */
export function buildStructuredReportPdf(
  report: AnalysisResponse,
  ctx: ReportExportContext = {}
): jsPDF {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 42;
  const maxWidth = pageWidth - margin * 2;
  let y = 46;

  const ensureSpace = (neededHeight = 28) => {
    if (y + neededHeight > pageHeight - 48) {
      doc.addPage();
      y = 46;
    }
  };

  const addSectionHeading = (title: string) => {
    ensureSpace(34);
    y += 8;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text(title, margin, y);
    y += 5;
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.75);
    doc.line(margin, y, pageWidth - margin, y);
    y += 14;
  };

  const addParagraph = (text: string, size = 10, color: [number, number, number] = [51, 65, 85]) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(size);
    doc.setTextColor(...color);
    const lines = doc.splitTextToSize(text, maxWidth) as string[];
    for (const line of lines) {
      ensureSpace(16);
      doc.text(line, margin, y);
      y += 14;
    }
  };

  const addBullet = (text: string, color: [number, number, number] = [30, 41, 59]) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(...color);
    const wrapped = doc.splitTextToSize(text, maxWidth - 14) as string[];
    wrapped.forEach((line, idx) => {
      ensureSpace(15);
      if (idx === 0) {
        doc.text("•", margin + 2, y);
      }
      doc.text(line, margin + 14, y);
      y += 14;
    });
    y += 2;
  };

  // Header
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(2, 132, 199);
  doc.text("MEDLENS CLINICAL VERIFICATION SUMMARY", margin, y);
  y += 18;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text(report.product.detected_name, margin, y);
  y += 18;

  const confidencePct = Math.round((report.confidence.identity_confidence || 0) * 100);
  const statusLabel = report.status.replace(/_/g, " ").toUpperCase();
  const metaParts = [
    `Form: ${report.product.dosage_form || "Unspecified"}`,
    `Manufacturer: ${report.product.manufacturer || "Unknown"}`,
    `Status: ${statusLabel} (${confidencePct}%)`,
  ];
  if (report.regulatory_schedule) metaParts.push(`Schedule: ${report.regulatory_schedule}`);
  if (report.batch_number) metaParts.push(`Batch: ${report.batch_number}`);
  if (report.expiry_date) metaParts.push(`Expiry: ${report.expiry_date}`);

  addParagraph(metaParts.join("   |   "), 9.5, [71, 85, 105]);
  y += 4;

  // Personal Safety Alerts
  const allergyMatches = ctx.allergyMatches ?? [];
  const duplicateSalts = ctx.duplicateSalts ?? [];
  const medInteractions = ctx.medInteractions ?? [];
  if (allergyMatches.length > 0 || duplicateSalts.length > 0 || medInteractions.length > 0) {
    addSectionHeading("Personal Safety & Interaction Alerts");
    for (const m of allergyMatches) {
      addBullet(`Allergy Conflict (${m.allergy}): Matches ${m.ingredient}.`, [185, 28, 28]);
    }
    for (const d of duplicateSalts) {
      addBullet(`Duplicate Active Salt (${d.salt}): Found in ${d.medications.join(" and ")}.`, [180, 83, 9]);
    }
    for (const i of medInteractions) {
      addBullet(`${i.ingredient_a} + ${i.ingredient_b} (${i.severity}): ${i.clinical_effect}`, [180, 83, 9]);
    }
  }

  // Active Ingredients
  addSectionHeading(`Active Ingredients (${report.active_ingredients.length})`);
  if (report.active_ingredients.length === 0) {
    addParagraph("No active pharmaceutical salts were extracted.", 10, [100, 116, 139]);
  } else {
    for (const ing of report.active_ingredients) {
      const strength = ing.strength.raw_text || "unspecified";
      const purpose = ing.therapeutic_purpose || ing.explanation || "";
      addBullet(`${ing.canonical_name} (${strength}) — ${purpose}`);
    }
  }

  // Simplified Usage & Safety Profile
  const { points: purposePoints, genericNote } = simplifyPurposeSummary(
    report.safety_profile.purpose_summary
  );
  const contraindications = simplifyClinicalItems(report.safety_profile.contraindications, 5);
  const precautions = simplifyClinicalItems(report.safety_profile.precautions, 5);
  const sideEffects = simplifyClinicalItems(report.safety_profile.adverse_effects, 5);

  if (purposePoints.length > 0 || genericNote) {
    addSectionHeading("What This Medicine Is Used For");
    for (const pt of purposePoints) addBullet(pt);
    if (genericNote) addParagraph(`Generic Option: ${genericNote}`, 9.5, [2, 132, 199]);
  }

  if (contraindications.length > 0) {
    addSectionHeading("Do Not Use If");
    for (const item of contraindications) addBullet(item, [153, 27, 27]);
  }

  if (precautions.length > 0) {
    addSectionHeading("Key Precautions");
    for (const item of precautions) addBullet(item);
  }

  if (sideEffects.length > 0) {
    addSectionHeading("Possible Side Effects");
    for (const item of sideEffects) addBullet(item);
  }

  // Limitations & Digest
  if (report.limitations?.length) {
    addSectionHeading("Important Note");
    for (const lim of report.limitations) addBullet(lim, [71, 85, 105]);
  }

  ensureSpace(30);
  y += 6;
  addParagraph(`Generated: ${new Date().toLocaleString()}`, 8.5, [100, 116, 139]);
  addParagraph(`Verification Digest: ${report.audit_hash}`, 8, [100, 116, 139]);

  return doc;
}

export function downloadStructuredReport(
  report: AnalysisResponse,
  ctx: ReportExportContext = {}
): void {
  const doc = buildStructuredReportPdf(report, ctx);
  doc.save(`medlens-${toFileSlug(report.product.detected_name)}-report.pdf`);
}
