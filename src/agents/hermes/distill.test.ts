import { describe, expect, it } from "vitest";
import { distillPatterns } from "./distill.js";
import { contextSignature } from "./sig.js";
import type { HermesInteraction } from "./types.js";

const BASE_TS = "2026-05-01T00:00:00.000Z";

function interaction(
  context: string,
  action: string,
  outcome: HermesInteraction["outcome"],
  offsetSec = 0,
  tags?: string[],
): HermesInteraction {
  const ts = new Date(Date.parse(BASE_TS) + offsetSec * 1000).toISOString();
  return {
    ts,
    context,
    contextSig: contextSignature(context),
    action,
    outcome,
    tags,
  };
}

describe("hermes/distill", () => {
  it("groups interactions with synonymous contexts and the same action", () => {
    const log = [
      interaction("bump version and publish", "run release-check then npm publish", "success", 0),
      interaction("publish AND bump version", "run release-check then npm publish", "success", 1),
      interaction("publish version bump", "run release-check then npm publish", "failure", 2),
    ];
    const patterns = distillPatterns(log, {
      minSupport: 2,
      examplesPerPattern: 2,
      maxPatterns: 10,
    });
    expect(patterns).toHaveLength(1);
    const [pattern] = patterns;
    expect(pattern.count).toBe(3);
    expect(pattern.successCount).toBe(2);
    expect(pattern.failureCount).toBe(1);
    expect(pattern.lastUsedTs).toBe(log[2].ts);
  });

  it("drops clusters below minSupport", () => {
    const log = [
      interaction("rare task", "did the rare thing", "success"),
      interaction("common task", "did the common thing", "success", 1),
      interaction("common task again", "did the common thing", "success", 2),
    ];
    const patterns = distillPatterns(log, {
      minSupport: 2,
      examplesPerPattern: 2,
      maxPatterns: 10,
    });
    // "rare task" is unique (1 entry); "common" sigs differ but both 1 entry.
    expect(patterns).toHaveLength(0);
  });

  it("collects tags from underlying interactions", () => {
    const log = [
      interaction("publish release", "run publish", "success", 0, ["release"]),
      interaction("publish release", "run publish", "success", 1, ["release", "npm"]),
    ];
    const [pattern] = distillPatterns(log, {
      minSupport: 2,
      examplesPerPattern: 2,
      maxPatterns: 10,
    });
    expect(pattern.tags).toEqual(["npm", "release"]);
  });

  it("generates stable ids for the same (context, action) cluster", () => {
    const log1 = [
      interaction("publish release", "run publish", "success", 0),
      interaction("publish release", "run publish", "success", 1),
    ];
    const log2 = [
      interaction("publish release", "run publish", "failure", 0),
      interaction("publish release", "run publish", "success", 1),
    ];
    const [a] = distillPatterns(log1, { minSupport: 2, examplesPerPattern: 2, maxPatterns: 10 });
    const [b] = distillPatterns(log2, { minSupport: 2, examplesPerPattern: 2, maxPatterns: 10 });
    expect(a.id).toBe(b.id);
  });

  it("caps the number of patterns at maxPatterns", () => {
    const log: HermesInteraction[] = [];
    for (let i = 0; i < 50; i += 1) {
      const ctx = `task variant ${i} alpha bravo`;
      log.push(interaction(ctx, `action ${i}`, "success", i));
      log.push(interaction(ctx, `action ${i}`, "success", i + 1));
    }
    const patterns = distillPatterns(log, {
      minSupport: 2,
      examplesPerPattern: 2,
      maxPatterns: 5,
    });
    expect(patterns).toHaveLength(5);
  });
});
