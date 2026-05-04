import { createHash } from "node:crypto";
import path from "node:path";
import { resolveStateDir } from "../../config/paths.js";

/**
 * Hermes data lives under `<stateDir>/hermes/<workspaceHash>/`.
 * The workspace hash isolates patterns per workspace so a "telegram bot"
 * agent doesn't pollute a "code review" agent's lessons.
 */
export type HermesPaths = {
  rootDir: string;
  workspaceDir: string;
  interactionsLog: string;
  stateFile: string;
};

export function hashWorkspace(workspaceDir: string): string {
  const normalized = path.resolve(workspaceDir);
  return createHash("sha256").update(normalized).digest("hex").slice(0, 16);
}

export function resolveHermesPaths(workspaceDir: string, baseDir?: string): HermesPaths {
  const root = baseDir ?? path.join(resolveStateDir(), "hermes");
  const workspaceHash = hashWorkspace(workspaceDir);
  const wsDir = path.join(root, workspaceHash);
  return {
    rootDir: root,
    workspaceDir: wsDir,
    interactionsLog: path.join(wsDir, "interactions.jsonl"),
    stateFile: path.join(wsDir, "state.json"),
  };
}
