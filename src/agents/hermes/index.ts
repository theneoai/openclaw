/**
 * Hermes — self-evolving agent learning loop.
 *
 * Records (context, action, outcome) interactions; periodically distills them
 * into reusable patterns; surfaces the strongest patterns back into the next
 * system prompt so the agent keeps the lessons it has earned.
 *
 * Quick start:
 *   import { HermesAgent } from "openclaw/agents/hermes";
 *   const hermes = new HermesAgent({ workspaceDir });
 *   await hermes.record({ context, action, outcome: "success" });
 *   const section = await hermes.buildPromptSection({ context, limit: 5 });
 *   // append `section` to your `extraSystemPrompt` in buildAgentSystemPrompt
 */
export { HermesAgent, type HermesAgentOptions } from "./agent.js";
export { HermesStore, type RecordInteractionInput } from "./store.js";
export { distillPatterns, DEFAULT_DISTILL, type DistillConfig } from "./distill.js";
export { recallPatterns, type RecallOptions } from "./recall.js";
export { buildHermesSection, type BuildHermesSectionOptions } from "./prompt.js";
export {
  scorePattern,
  rankPatterns,
  smoothedSuccessRate,
  recencyMultiplier,
  DEFAULT_SCORING,
  type ScoringConfig,
} from "./scoring.js";
export { contextSignature, contextSimilarity, tokenize } from "./sig.js";
export { resolveHermesPaths, hashWorkspace, type HermesPaths } from "./paths.js";
export {
  HERMES_STATE_VERSION,
  type HermesInteraction,
  type HermesPattern,
  type HermesState,
  type InteractionOutcome,
} from "./types.js";
