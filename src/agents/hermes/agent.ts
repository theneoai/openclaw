import { distillPatterns, DEFAULT_DISTILL, type DistillConfig } from "./distill.js";
import { buildHermesSection, type BuildHermesSectionOptions } from "./prompt.js";
import { recallPatterns, type RecallOptions } from "./recall.js";
import { HermesStore, type RecordInteractionInput } from "./store.js";
import type { HermesInteraction, HermesPattern, HermesState } from "./types.js";

export type HermesAgentOptions = {
  workspaceDir: string;
  /** Override the storage root (defaults to `<stateDir>/hermes`). For tests. */
  baseDir?: string;
  /** Re-distill after every N interactions. Default 5. */
  distillEvery?: number;
  /** Distill knobs. */
  distillConfig?: Partial<DistillConfig>;
};

const DEFAULT_DISTILL_EVERY = 5;

/**
 * High-level Hermes orchestrator: record -> auto-distill -> recall -> render.
 *
 * Design goal: "the agent gets sharper the more it is used". Every recorded
 * interaction lands in an append-only log; once enough new entries accumulate,
 * patterns are recomputed; recall surfaces those patterns into the next
 * system prompt. No external services required.
 */
export class HermesAgent {
  readonly store: HermesStore;
  private readonly distillEvery: number;
  private readonly distillConfig: DistillConfig;

  constructor(options: HermesAgentOptions) {
    this.store = new HermesStore(options.workspaceDir, options.baseDir);
    this.distillEvery = Math.max(1, options.distillEvery ?? DEFAULT_DISTILL_EVERY);
    this.distillConfig = { ...DEFAULT_DISTILL, ...options.distillConfig };
  }

  async record(input: RecordInteractionInput): Promise<{
    interaction: HermesInteraction;
    distilled: boolean;
    state: HermesState;
  }> {
    const interaction = await this.store.recordInteraction(input);
    const previous = await this.store.readState();
    const newCount = previous.interactionCount + 1;
    let distilled = false;
    let state: HermesState = { ...previous, interactionCount: newCount };
    // Re-distill every N interactions since the very first record. Simple modulo
    // beats tracking "last distilled count": no extra state to keep in sync, and
    // it stays correct across restarts and external log appends.
    if (newCount % this.distillEvery === 0) {
      state = await this.distill();
      distilled = true;
    } else {
      await this.store.writeState(state);
    }
    return { interaction, distilled, state };
  }

  /**
   * Force a full re-distill from the interaction log. Idempotent.
   */
  async distill(): Promise<HermesState> {
    const interactions = await this.store.readInteractions();
    const patterns = distillPatterns(interactions, this.distillConfig);
    return this.store.upsertPatterns(patterns, interactions.length);
  }

  async recall(options: RecallOptions = {}): Promise<HermesPattern[]> {
    const state = await this.store.readState();
    return recallPatterns(state.patterns, options);
  }

  /**
   * Convenience: produce the system-prompt section in one call. Returns
   * an empty string when there is nothing to surface.
   */
  async buildPromptSection(
    options: RecallOptions & BuildHermesSectionOptions = {},
  ): Promise<string> {
    const patterns = await this.recall(options);
    return buildHermesSection(patterns, options);
  }

  async stats(): Promise<{
    interactions: number;
    patterns: number;
    lastDistilledTs?: string;
  }> {
    const state = await this.store.readState();
    return {
      interactions: state.interactionCount,
      patterns: state.patterns.length,
      lastDistilledTs: state.lastDistilledTs,
    };
  }

  async reset(): Promise<void> {
    await this.store.clear();
  }
}
