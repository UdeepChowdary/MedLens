/**
 * Cleans and simplifies verbose openFDA / IUPAC / PMBJP clinical strings into concise,
 * patient-friendly points for both the Results UI and PDF exports.
 */

const BOILERPLATE_PATTERNS: RegExp[] = [
  /standard chemical identifier\s*:/i,
  /regulated pharmaceutical substance listed under/i,
  /clinical trials experience/i,
  /because clinical trials are conducted under widely varying conditions/i,
  /to report suspected adverse reactions/i,
  /1-800-fda-1088|www\.fda\.gov\/medwatch/i,
  /available under pradhan mantri/i,
  /pradhan mantri bhartiya janaushadhi/i,
];

const FDA_SECTION_PREFIX_RE =
  /^\s*\d+(?:\.\d+)?\s+(?:INDICATIONS AND USAGE|CONTRAINDICATIONS|WARNINGS AND PRECAUTIONS|ADVERSE REACTIONS|DOSAGE AND ADMINISTRATION|DRUG INTERACTIONS|USE IN SPECIFIC POPULATIONS)\b[:\s-]*/i;

const INLINE_REF_RE = /\[see\s+[^\]]+\]|\(\s*\d+(?:\.\d+)?\s*\)/gi;

function cleanClinicalSentence(raw: string): string {
  let text = raw
    .replace(FDA_SECTION_PREFIX_RE, "")
    .replace(INLINE_REF_RE, "")
    .replace(/\s+/g, " ")
    .trim();

  // Trim dangling colons or punctuation and space before punctuation
  text = text
    .replace(/^[:\-–•|,\s]+/, "")
    .replace(/\s+([.,;!?])/g, "$1")
    .trim();
  if (text && !/[.!?)]$/.test(text)) {
    text = `${text}.`;
  }
  return text;
}

function summarizeToConcisePoint(text: string, maxLen = 175): string {
  if (text.length <= maxLen) return text;
  // Prefer stopping cleanly at the first sentence boundary if long
  const sentenceEnd = text.search(/[.!?]\s+[A-Z]/);
  if (sentenceEnd > 35 && sentenceEnd <= maxLen) {
    return text.slice(0, sentenceEnd + 1).trim();
  }
  const clipped = text.slice(0, maxLen - 1);
  const lastSpace = clipped.lastIndexOf(" ");
  return `${(lastSpace > 80 ? clipped.slice(0, lastSpace) : clipped).trim()}…`;
}

function isDuplicateClinicalPoint(candidate: string, existing: string[]): boolean {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const cNorm = norm(candidate);
  if (!cNorm) return true;
  return existing.some((ex) => {
    const eNorm = norm(ex);
    return eNorm === cNorm || eNorm.includes(cNorm) || cNorm.includes(eNorm);
  });
}

export interface SimplifiedPurpose {
  points: string[];
  genericNote?: string;
}

export function simplifyPurposeSummary(raw: string, maxPoints = 4): SimplifiedPurpose {
  if (!raw || !raw.trim()) {
    return { points: [] };
  }

  let genericNote: string | undefined;
  const rawSegments = raw
    .split(/\s*\|\s*|\r?\n+/)
    .flatMap((seg) => seg.split(/(?<=[.!?])\s+(?=[A-Z0-9])/))
    .map((s) => s.trim())
    .filter(Boolean);

  const points: string[] = [];
  for (const seg of rawSegments) {
    if (/pradhan mantri|pmbj/i.test(seg) && !genericNote) {
      genericNote = cleanClinicalSentence(seg);
      continue;
    }
    if (BOILERPLATE_PATTERNS.some((re) => re.test(seg))) {
      continue;
    }
    const cleaned = cleanClinicalSentence(seg);
    if (cleaned.length < 12) continue;

    const concise = summarizeToConcisePoint(cleaned, 180);
    if (!isDuplicateClinicalPoint(concise, points)) {
      points.push(concise);
    }
    if (points.length >= maxPoints) break;
  }

  return { points, genericNote };
}

export function simplifyClinicalItems(items: string[], maxItems = 5): string[] {
  if (!items || items.length === 0) return [];

  const result: string[] = [];
  for (const rawItem of items) {
    if (!rawItem || BOILERPLATE_PATTERNS.some((re) => re.test(rawItem))) {
      continue;
    }
    const cleaned = cleanClinicalSentence(rawItem);
    if (cleaned.length < 6) continue;

    const concise = summarizeToConcisePoint(cleaned, 175);
    if (!isDuplicateClinicalPoint(concise, result)) {
      result.push(concise);
    }
    if (result.length >= maxItems) break;
  }

  return result;
}
