import type { HermesPattern } from "./types.js";

const DAY_MS = 24 * 60 * 60 * 1000;

export type ScoringConfig = {
  /** Half-life (in days) for the recency component. Default 30. */
  halfLifeDays: number;
  /** Laplace prior alpha for success-rate smoothing. Default 1. */
  priorAlpha: number;
  /** Laplace prior beta for success-rate smoothing. Default 1. */
  priorBeta: number;
};

export const DEFAULT_SCORING: ScoringConfig = {
  halfLifeDays: 30,
  priorAlpha: 1,
  priorBeta: 1,
};

/**
 * Smoothed success rate. Pure (success/count) is too jumpy at low N — a single
 * win shouldn't pin the score to 1.0. Laplace smoothing (Beta(α, β) prior)
 * pulls early estimates toward 0.5 and lets confidence accrue with use.
 */
export function smoothedSuccessRate(
  successCount: number,
  failureCount: number,
  config: ScoringConfig = DEFAULT_SCORING,
): number {
  const a = Math.max(0, successCount) + config.priorAlpha;
  const b = Math.max(0, failureCount) + config.priorBeta;
  return a / (a + b);
}

/**
 * Exponential decay: 1.0 at age 0, 0.5 at one half-life, 0.25 at two.
 */
export function recencyMultiplier(
  ageDays: number,
  halfLifeDays = DEFAULT_SCORING.halfLifeDays,
): number {
  if (!Number.isFinite(halfLifeDays) || halfLifeDays <= 0) {
    return 1;
  }
  const clamped = Math.max(0, ageDays);
  const lambda = Math.LN2 / halfLifeDays;
  return Math.exp(-lambda * clamped);
}

/**
 * Composite score: success-rate (Bayes-smoothed) × log-volume × recency.
 *
 * - success rate: how reliable the pattern is.
 * - log(1 + count): more evidence -> more confidence, but with diminishing returns
 *   so a 100-use pattern doesn't drown out a 5-use one with a perfect record.
 * - recency: a pattern unused for half a year is less likely to apply.
 */
export function scorePattern(
  pattern: HermesPattern,
  nowMs: number = Date.now(),
  config: ScoringConfig = DEFAULT_SCORING,
): number {
  const rate = smoothedSuccessRate(pattern.successCount, pattern.failureCount, config);
  const volume = Math.log1p(Math.max(0, pattern.count));
  const lastTs = Date.parse(pattern.lastUsedTs);
  const ageDays = Number.isFinite(lastTs) ? Math.max(0, (nowMs - lastTs) / DAY_MS) : Infinity;
  const recency = recencyMultiplier(ageDays, config.halfLifeDays);
  return rate * volume * recency;
}

/**
 * Sort patterns by score (highest first). Stable for equal scores via id tiebreak.
 */
export function rankPatterns(
  patterns: HermesPattern[],
  nowMs: number = Date.now(),
  config: ScoringConfig = DEFAULT_SCORING,
): HermesPattern[] {
  return patterns
    .map((pattern) => ({ pattern, score: scorePattern(pattern, nowMs, config) }))
    .toSorted((a, b) => {
      if (b.score !== a.score) {
        return b.score - a.score;
      }
      return a.pattern.id.localeCompare(b.pattern.id);
    })
    .map((entry) => entry.pattern);
}
