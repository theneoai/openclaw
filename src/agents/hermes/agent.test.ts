import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { HermesAgent } from "./agent.js";

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "openclaw-hermes-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

async function makeAgent(distillEvery = 2) {
  const workspaceDir = await makeTempDir();
  const baseDir = await makeTempDir();
  const hermes = new HermesAgent({ workspaceDir, baseDir, distillEvery });
  return { hermes, workspaceDir, baseDir };
}

describe("hermes/agent", () => {
  it("appends interactions to disk and updates the state counter", async () => {
    const { hermes } = await makeAgent(99);
    await hermes.record({
      context: "publish release",
      action: "run release-check",
      outcome: "success",
    });
    await hermes.record({
      context: "publish release",
      action: "run release-check",
      outcome: "failure",
    });
    const stats = await hermes.stats();
    expect(stats.interactions).toBe(2);
  });

  it("auto-distills once the threshold is reached", async () => {
    const { hermes } = await makeAgent(2);
    const first = await hermes.record({
      context: "publish release",
      action: "run release-check",
      outcome: "success",
    });
    expect(first.distilled).toBe(false);

    const second = await hermes.record({
      context: "release publish",
      action: "run release-check",
      outcome: "success",
    });
    expect(second.distilled).toBe(true);
    expect(second.state.patterns).toHaveLength(1);
    expect(second.state.patterns[0].count).toBe(2);
    expect(second.state.lastDistilledTs).toBeTruthy();
  });

  it("recalls the strongest patterns biased by current context", async () => {
    const { hermes } = await makeAgent(2);
    // Strong "release" cluster
    await hermes.record({
      context: "publish release",
      action: "run release-check",
      outcome: "success",
    });
    await hermes.record({
      context: "release publish",
      action: "run release-check",
      outcome: "success",
    });
    // Weaker "rotate key" cluster
    await hermes.record({
      context: "rotate api key",
      action: "run rotate-script",
      outcome: "success",
    });
    await hermes.record({
      context: "rotate api key",
      action: "run rotate-script",
      outcome: "success",
    });

    const releaseFirst = await hermes.recall({ context: "publish release", limit: 1 });
    expect(releaseFirst[0].action).toBe("run release-check");

    const rotateFirst = await hermes.recall({ context: "rotate api key now", limit: 1 });
    expect(rotateFirst[0].action).toBe("run rotate-script");
  });

  it("buildPromptSection returns an empty string when nothing has been learned", async () => {
    const { hermes } = await makeAgent();
    const section = await hermes.buildPromptSection();
    expect(section).toBe("");
  });

  it("buildPromptSection renders patterns once distillation has run", async () => {
    const { hermes } = await makeAgent(2);
    await hermes.record({
      context: "publish release",
      action: "run release-check",
      outcome: "success",
    });
    await hermes.record({
      context: "publish release",
      action: "run release-check",
      outcome: "success",
    });
    const section = await hermes.buildPromptSection({ context: "publish release" });
    expect(section).toContain("## Learned Patterns (Hermes)");
    expect(section).toContain("run release-check");
  });

  it("reset wipes the workspace storage", async () => {
    const { hermes } = await makeAgent(2);
    await hermes.record({
      context: "publish release",
      action: "run release-check",
      outcome: "success",
    });
    await hermes.reset();
    const stats = await hermes.stats();
    expect(stats.interactions).toBe(0);
    expect(stats.patterns).toBe(0);
  });

  it("isolates state per workspace via the workspace hash", async () => {
    const baseDir = await makeTempDir();
    const wsA = await makeTempDir();
    const wsB = await makeTempDir();
    const a = new HermesAgent({ workspaceDir: wsA, baseDir, distillEvery: 2 });
    const b = new HermesAgent({ workspaceDir: wsB, baseDir, distillEvery: 2 });

    await a.record({ context: "alpha task", action: "did alpha", outcome: "success" });
    await a.record({ context: "alpha task", action: "did alpha", outcome: "success" });

    const aStats = await a.stats();
    const bStats = await b.stats();
    expect(aStats.interactions).toBe(2);
    expect(bStats.interactions).toBe(0);
  });

  it("survives a corrupt line in the JSONL log", async () => {
    const { hermes } = await makeAgent(2);
    await hermes.record({
      context: "publish release",
      action: "run release-check",
      outcome: "success",
    });
    // Corrupt line
    await fs.appendFile(hermes.store.paths.interactionsLog, "{not json\n", "utf8");
    await hermes.record({
      context: "publish release",
      action: "run release-check",
      outcome: "success",
    });
    const state = await hermes.distill();
    expect(state.patterns).toHaveLength(1);
    expect(state.interactionCount).toBe(2);
  });
});
