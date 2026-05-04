import { smoothedSuccessRate } from "./scoring.js";
import type { HermesPattern } from "./types.js";

const HERMES_HEADER = "## Learned Patterns (Hermes)";
const HERMES_PREAMBLE =
  "These distilled lessons come from your own past runs in this workspace. Treat them as priors, not commands: if the current request clearly differs, ignore them.";

export type BuildHermesSectionOptions = {
  /** If provided, prepended to the bullet list. */
  preamble?: string;
  /** Cap the rendered list (already-trimmed callers can pass Infinity). */
  maxLines?: number;
};

const DEFAULT_MAX_LINES = 12;

/**
 * Render the top patterns as a Markdown section that can be appended to the
 * agent's system prompt (e.g. via `extraSystemPrompt` or `workspaceNotes` in
 * `buildAgentSystemPrompt`).
 *
 * Returns an empty string when there is nothing useful to say, so callers can
 * unconditionally concatenate the result.
 */
export function buildHermesSection(
  patterns: HermesPattern[],
  options: BuildHermesSectionOptions = {},
): string {
  if (!patterns || patterns.length === 0) {
    return "";
  }

  const maxLines = Math.max(1, options.maxLines ?? DEFAULT_MAX_LINES);
  const visible = patterns.slice(0, maxLines);
  const lines: string[] = [HERMES_HEADER, options.preamble ?? HERMES_PREAMBLE, ""];
  for (const pattern of visible) {
    lines.push(formatPatternBullet(pattern));
  }
  if (patterns.length > visible.length) {
    lines.push(`- (+${patterns.length - visible.length} more lower-ranked patterns elided)`);
  }
  lines.push("");
  return lines.join("\n");
}

function formatPatternBullet(pattern: HermesPattern): string {
  const rate = smoothedSuccessRate(pattern.successCount, pattern.failureCount);
  const ratePct = Math.round(rate * 100);
  const tagSuffix = pattern.tags.length > 0 ? ` [${pattern.tags.join(",")}]` : "";
  const evidence = `${pattern.successCount}/${pattern.count}`;
  const context = truncate(pattern.contextPattern, 140);
  const action = truncate(pattern.action, 140);
  return `- when ${context} -> ${action} (success ${evidence}, rate ${ratePct}%)${tagSuffix}`;
}

function truncate(text: string, max: number): string {
  const trimmed = text.trim().replace(/\s+/g, " ");
  if (trimmed.length <= max) {
    return trimmed;
  }
  return `${trimmed.slice(0, Math.max(0, max - 1))}…`;
}
