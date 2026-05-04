import fs from "node:fs/promises";
import path from "node:path";
import { resolveHermesPaths, type HermesPaths } from "./paths.js";
import { contextSignature } from "./sig.js";
import {
  HERMES_STATE_VERSION,
  type HermesInteraction,
  type HermesPattern,
  type HermesState,
  type InteractionOutcome,
} from "./types.js";

export type RecordInteractionInput = {
  context: string;
  action: string;
  outcome?: InteractionOutcome;
  notes?: string;
  tags?: string[];
  ts?: string;
};

/**
 * File-backed Hermes store. Cheap on purpose:
 * - interactions.jsonl: append-only audit trail
 * - state.json: distilled patterns + counters
 *
 * No SQLite, no embeddings — those can be layered on later via the
 * MemorySearchManager if a workspace wants semantic recall. The point of this
 * baseline is that it works in any sandbox with just a writable directory.
 */
export class HermesStore {
  readonly paths: HermesPaths;

  constructor(workspaceDir: string, baseDir?: string) {
    this.paths = resolveHermesPaths(workspaceDir, baseDir);
  }

  async ensureDir(): Promise<void> {
    await fs.mkdir(this.paths.workspaceDir, { recursive: true });
  }

  async recordInteraction(input: RecordInteractionInput): Promise<HermesInteraction> {
    await this.ensureDir();
    const ts = input.ts ?? new Date().toISOString();
    const outcome: InteractionOutcome = input.outcome ?? "unknown";
    const interaction: HermesInteraction = {
      ts,
      context: input.context.trim(),
      contextSig: contextSignature(input.context),
      action: input.action.trim(),
      outcome,
      notes: input.notes?.trim() || undefined,
      tags: input.tags && input.tags.length > 0 ? [...input.tags] : undefined,
    };
    const line = `${JSON.stringify(interaction)}\n`;
    await fs.appendFile(this.paths.interactionsLog, line, "utf8");
    return interaction;
  }

  async readInteractions(): Promise<HermesInteraction[]> {
    let raw: string;
    try {
      raw = await fs.readFile(this.paths.interactionsLog, "utf8");
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        return [];
      }
      throw err;
    }
    const out: HermesInteraction[] = [];
    for (const line of raw.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) {
        continue;
      }
      try {
        const parsed = JSON.parse(trimmed) as HermesInteraction;
        if (parsed && typeof parsed.context === "string" && typeof parsed.action === "string") {
          out.push(parsed);
        }
      } catch {
        // Skip corrupt lines; an append-only log can survive a bad write.
      }
    }
    return out;
  }

  async readState(): Promise<HermesState> {
    try {
      const raw = await fs.readFile(this.paths.stateFile, "utf8");
      const parsed = JSON.parse(raw) as HermesState;
      if (parsed && parsed.version === HERMES_STATE_VERSION && Array.isArray(parsed.patterns)) {
        return parsed;
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
        throw err;
      }
    }
    return { version: HERMES_STATE_VERSION, patterns: [], interactionCount: 0 };
  }

  async writeState(state: HermesState): Promise<void> {
    await this.ensureDir();
    const tmp = `${this.paths.stateFile}.tmp.${process.pid}.${Date.now()}`;
    const payload = JSON.stringify({ ...state, version: HERMES_STATE_VERSION }, null, 2);
    await fs.writeFile(tmp, payload, "utf8");
    await fs.rename(tmp, this.paths.stateFile);
  }

  async upsertPatterns(patterns: HermesPattern[], interactionCount: number): Promise<HermesState> {
    const state: HermesState = {
      version: HERMES_STATE_VERSION,
      patterns,
      interactionCount,
      lastDistilledTs: new Date().toISOString(),
    };
    await this.writeState(state);
    return state;
  }

  /**
   * Wipe all Hermes data for this workspace. Used for tests and `hermes reset`.
   */
  async clear(): Promise<void> {
    try {
      await fs.rm(this.paths.workspaceDir, { recursive: true, force: true });
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
        throw err;
      }
    }
  }

  describePathsRelative(homeDir: string): { interactions: string; state: string } {
    return {
      interactions: path.relative(homeDir, this.paths.interactionsLog),
      state: path.relative(homeDir, this.paths.stateFile),
    };
  }
}
