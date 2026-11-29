// Duplicate hints for moderators (plan §6.6). Flag, never block.

const STOP = new Set(["the", "a", "an", "of", "and", "in", "at", "for", "to", "on", "2024", "2025", "2026", "2027"]);

function tokens(title: string): Set<string> {
  return new Set(
    title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9\s]/g, " ").split(/\s+/)
      .filter((t) => t.length > 1 && !STOP.has(t)),
  );
}

/** Jaccard similarity of significant words, 0..1. */
export function titleSimilarity(a: string, b: string): number {
  const ta = tokens(a), tb = tokens(b);
  if (ta.size === 0 || tb.size === 0) return 0;
  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter++;
  return inter / (ta.size + tb.size - inter);
}

export const SIMILAR_TITLE_THRESHOLD = 0.6;
