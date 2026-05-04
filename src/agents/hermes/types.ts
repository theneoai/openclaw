/**
 * Hermes self-evolving agent: type contracts.
 *
 * Hermes records what an agent did in past interactions, distills repeated
 * (context -> action) shapes into reusable Patterns, and feeds the highest-
 * scoring Patterns back into the system prompt of future runs. Successful
 * patterns reinforce; failures decay; the agent gets sharper the more it
 * is used.
 */

export type InteractionOutcome = "success" | "failure" | "unknown";

/**
 * One raw record of "agent did X in context Y, with outcome Z".
 * Append-only; never edited in place.
 */
export type HermesInteraction = {
  /** ISO 8601 timestamp (ms precision via Date.toISOString). */
  ts: string;
  /** Free-form short summary of the situation/intent (<= ~280 chars). */
  context: string;
  /** Stable signature derived from context (used to group similar entries). */
  contextSig: string;
  /** What the agent did. Short, imperative ("ran tests", "edited config"). */
  action: string;
  /** Outcome label and optional notes from caller. */
  outcome: InteractionOutcome;
  /** Optional free-form notes (e.g. error message snippet). */
  notes?: string;
  /** Optional tags ("docs", "build", "telegram", ...). */
  tags?: string[];
};

/**
 * A distilled, reusable lesson: "in situations like X, do Y (this has
 * worked N out of M times)". Recomputed by the distiller from
 * interactions.jsonl.
 */
export type HermesPattern = {
  id: string;
  /** Canonical context summary that represents the cluster. */
  contextPattern: string;
  /** The action that proved useful in this cluster. */
  action: string;
  count: number;
  successCount: number;
  failureCount: number;
  /** Last time this pattern was reinforced (ISO 8601). */
  lastUsedTs: string;
  /** Up to a few representative interaction snippets. */
  examples: string[];
  /** Tags carried over from the underlying interactions. */
  tags: string[];
};

/**
 * Persisted state for a single workspace.
 */
export type HermesState = {
  version: 1;
  patterns: HermesPattern[];
  /** Total interactions ever recorded for this workspace. */
  interactionCount: number;
  /** ISO 8601 timestamp of the most recent distill pass. */
  lastDistilledTs?: string;
};

export const HERMES_STATE_VERSION = 1 as const;
