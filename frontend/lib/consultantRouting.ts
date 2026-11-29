/**
 * Pure intent-routing helper for the Clinical AI Consultant.
 * Routes combination/allergy checks -> Tool Agent, monograph/toxicity -> RAG, dietary/general -> SSE Stream.
 */

export type ConsultantPipeline = "tools" | "rag" | "stream";

export function detectAutoPipeline(query: string): ConsultantPipeline {
  const qLower = query.toLowerCase();
  const isDietaryTiming =
    /\bwith\s+(?:a\s+)?(?:food|milk|water|meals?|breakfast|lunch|dinner|tea|coffee|juice|empty stomach)\b/.test(
      qLower
    );

  const hasExplicitToolCue =
    /\b(?:interact\w*|combin\w*|together|concurrent\w*|alongside|allergy|allergies|boxed\s+warning|duplicate)\b/.test(
      qLower
    ) ||
    (!isDietaryTiming && /\b(?:take|mix|use)\b[\s\S]*\bwith\b/.test(qLower));

  if (hasExplicitToolCue) return "tools";

  if (/\b(?:mechanism|pharmacopeia|toxicity|pregnancy|monograph|overdose|antidote|contraindicat\w*)\b/.test(qLower)) {
    return "rag";
  }

  return "stream";
}
