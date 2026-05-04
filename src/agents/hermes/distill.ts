import { createHash } from "node:crypto";
import { contextSimilarity, contextSignature } from "./sig.js";
import type { HermesInteraction, HermesPattern } from "./types.js";

const DEFAULT_MIN_SUPPORT = 2;
const DEFAULT_EXAMPLES_PER_PATTERN = 3;
const DEFAULT_MAX_PATTERNS = 200;

export type DistillConfig = {
  /** Minimum interactions a (context, action) cluster needs before becoming a pattern. */
  minSupport: number;
  /** Examples preserved per pattern for grounding. */
  examplesPerPattern: number;
  /** Hard cap so the prompt-injectable set stays small. */
  maxPatterns: number;
};

export const DEFAULT_DISTILL: DistillConfig = {
  minSupport: DEFAULT_MIN_SUPPORT,
  examplesPerPattern: DEFAULT_EXAMPLES_PER_PATTERN,
  maxPatterns: DEFAULT_MAX_PATTERNS,
};

/**
 * Group interactions by (contextSig, normalized action) and emit a pattern per
 * cluster that has at least `minSupport` entries.
 *
 * "Self-evolving" lives here: each rerun consumes the full append-only log,
 * so newly-recorded interactions reinforce or weaken whatever patterns the
 * agent had last time. Pure function — given the same log, same patterns out.
 */
export function distillPatterns(
  interactions: HermesInteraction[],
  config: DistillConfig = DEFAULT_DISTILL,
): HermesPattern[] {
  type Bucket = {
    contextSig: string;
    action: string;
    contexts: string[];
    examples: string[];
    count: number;
    successCount: number;
    failureCount: number;
    lastUsedTs: string;
    tags: Set<string>;
  };

  const buckets = new Map<string, Bucket>();
  for (const interaction of interactions) {
    const sig = interaction.contextSig || contextSignature(interaction.context);
    const normalizedAction = interaction.action.trim().toLowerCase();
    const key = `${sig}::${normalizedAction}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        contextSig: sig,
        action: interaction.action.trim(),
        contexts: [],
        examples: [],
        count: 0,
        successCount: 0,
        failureCount: 0,
        lastUsedTs: interaction.ts,
        tags: new Set<string>(),
      };
      buckets.set(key, bucket);
    }
    bucket.count += 1;
    if (interaction.outcome === "success") {
      bucket.successCount += 1;
    } else if (interaction.outcome === "failure") {
      bucket.failureCount += 1;
    }
    if (interaction.ts > bucket.lastUsedTs) {
      bucket.lastUsedTs = interaction.ts;
    }
    if (bucket.contexts.length < 8) {
      bucket.contexts.push(interaction.context);
    }
    if (bucket.examples.length < config.examplesPerPattern && interaction.notes) {
      bucket.examples.push(`${interaction.context} -> ${interaction.notes}`);
    }
    if (interaction.tags) {
      for (const tag of interaction.tags) {
        bucket.tags.add(tag);
      }
    }
  }

  const patterns: HermesPattern[] = [];
  for (const bucket of buckets.values()) {
    if (bucket.count < config.minSupport) {
      continue;
    }
    const id = createHash("sha256")
      .update(`${bucket.contextSig}::${bucket.action.toLowerCase()}`)
      .digest("hex")
      .slice(0, 16);
    const contextPattern = pickRepresentativeContext(bucket.contexts);
    const examples =
      bucket.examples.length > 0
        ? bucket.examples
        : bucket.contexts.slice(0, config.examplesPerPattern);
    patterns.push({
      id,
      contextPattern,
      action: bucket.action,
      count: bucket.count,
      successCount: bucket.successCount,
      failureCount: bucket.failureCount,
      lastUsedTs: bucket.lastUsedTs,
      examples,
      tags: [...bucket.tags].toSorted(),
    });
  }

  if (patterns.length <= config.maxPatterns) {
    return patterns;
  }
  // If we have more candidates than the cap, keep the ones with the most
  // evidence first; ranking by score happens at recall time.
  return patterns
    .toSorted((a, b) => b.count - a.count || b.lastUsedTs.localeCompare(a.lastUsedTs))
    .slice(0, config.maxPatterns);
}

/**
 * Choose the context phrase whose token set is closest to the cluster centroid
 * (highest mean similarity to the others). Falls back to the longest entry.
 */
function pickRepresentativeContext(contexts: string[]): string {
  if (contexts.length === 0) {
    return "";
  }
  if (contexts.length === 1) {
    return contexts[0];
  }
  let best = contexts[0];
  let bestScore = -Infinity;
  for (const candidate of contexts) {
    let total = 0;
    for (const other of contexts) {
      if (other === candidate) {
        continue;
      }
      total += contextSimilarity(candidate, other);
    }
    const mean = total / Math.max(1, contexts.length - 1);
    if (mean > bestScore || (mean === bestScore && candidate.length > best.length)) {
      best = candidate;
      bestScore = mean;
    }
  }
  return best;
}
