import { rankPatterns, scorePattern, type ScoringConfig, DEFAULT_SCORING } from "./scoring.js";
import { contextSimilarity } from "./sig.js";
import type { HermesPattern } from "./types.js";

export type RecallOptions = {
  /** Up to N patterns. Default 5. */
  limit?: number;
  /** Optional context to bias the ranking; patterns relevant to this win. */
  context?: string;
  /** Drop patterns whose final score falls below this. Default 0. */
  minScore?: number;
  /** Override scoring knobs (half-life, prior). */
  scoring?: ScoringConfig;
  /** "now" for tests. */
  nowMs?: number;
  /** Tag filter — keep only patterns tagged with at least one of these. */
  tags?: string[];
};

const DEFAULT_LIMIT = 5;
const MIN_RELEVANT_SIM = 0.1;
const CONTEXT_BIAS_WEIGHT = 2;

/**
 * Pick the top-K patterns to surface back to the agent.
 *
 * Two-stage:
 *  1. score each pattern with the scoring module (success rate × volume × recency).
 *  2. if a current context is supplied, prefer situationally-relevant patterns:
 *     when at least one pattern has non-trivial overlap with the context, drop
 *     the unrelated patterns from consideration. This stops a high-volume
 *     "general" pattern from drowning out a smaller pattern that actually
 *     applies. If nothing overlaps, fall back to the global ranking so the
 *     agent still gets its top evergreen lessons.
 */
export function recallPatterns(
  patterns: HermesPattern[],
  options: RecallOptions = {},
): HermesPattern[] {
  const limit = Math.max(1, options.limit ?? DEFAULT_LIMIT);
  const minScore = options.minScore ?? 0;
  const nowMs = options.nowMs ?? Date.now();
  const scoring = options.scoring ?? DEFAULT_SCORING;

  let candidates = patterns;
  if (options.tags && options.tags.length > 0) {
    const wanted = new Set(options.tags);
    candidates = candidates.filter((pattern) => pattern.tags.some((tag) => wanted.has(tag)));
  }
  if (candidates.length === 0) {
    return [];
  }

  if (!options.context?.trim()) {
    return rankPatterns(candidates, nowMs, scoring)
      .filter((pattern) => scorePattern(pattern, nowMs, scoring) >= minScore)
      .slice(0, limit);
  }

  const ctx = options.context;
  const scored = candidates.map((pattern) => {
    const base = scorePattern(pattern, nowMs, scoring);
    const sim = contextSimilarity(ctx, pattern.contextPattern);
    return { pattern, base, sim };
  });

  const hasRelevant = scored.some((entry) => entry.sim >= MIN_RELEVANT_SIM);
  const focused = hasRelevant ? scored.filter((entry) => entry.sim >= MIN_RELEVANT_SIM) : scored;

  return focused
    .map((entry) => ({
      pattern: entry.pattern,
      score: entry.base * (1 + entry.sim * CONTEXT_BIAS_WEIGHT),
      sim: entry.sim,
    }))
    .filter((entry) => entry.score >= minScore)
    .toSorted((a, b) => {
      if (b.score !== a.score) {
        return b.score - a.score;
      }
      if (b.sim !== a.sim) {
        return b.sim - a.sim;
      }
      return a.pattern.id.localeCompare(b.pattern.id);
    })
    .slice(0, limit)
    .map((entry) => entry.pattern);
}
