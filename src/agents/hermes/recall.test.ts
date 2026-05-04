import { describe, expect, it } from "vitest";
import { recallPatterns } from "./recall.js";
import type { HermesPattern } from "./types.js";

const NOW_MS = Date.UTC(2026, 4, 1, 0, 0, 0);
const DAY_MS = 24 * 60 * 60 * 1000;

function pattern(p: Partial<HermesPattern>): HermesPattern {
  return {
    id: "id",
    contextPattern: "ctx",
    action: "action",
    count: 1,
    successCount: 1,
    failureCount: 0,
    lastUsedTs: new Date(NOW_MS).toISOString(),
    examples: [],
    tags: [],
    ...p,
  };
}

describe("hermes/recall", () => {
  it("returns top-K patterns sorted by score when no context given", () => {
    const patterns = [
      pattern({ id: "low", count: 2, successCount: 1 }),
      pattern({ id: "high", count: 50, successCount: 49 }),
      pattern({ id: "mid", count: 10, successCount: 8 }),
    ];
    const recalled = recallPatterns(patterns, { limit: 2, nowMs: NOW_MS });
    expect(recalled.map((p) => p.id)).toEqual(["high", "mid"]);
  });

  it("biases toward situationally-relevant patterns when context is given", () => {
    const patterns = [
      pattern({
        id: "general",
        contextPattern: "deploy beta release",
        count: 100,
        successCount: 99,
      }),
      pattern({
        id: "specific",
        contextPattern: "rotate api key",
        count: 4,
        successCount: 4,
      }),
    ];
    const recalled = recallPatterns(patterns, {
      context: "rotate api key for prod",
      limit: 1,
      nowMs: NOW_MS,
    });
    expect(recalled[0].id).toBe("specific");
  });

  it("filters by tag when tags option is provided", () => {
    const patterns = [
      pattern({ id: "release", tags: ["release"] }),
      pattern({ id: "docs", tags: ["docs"] }),
    ];
    const recalled = recallPatterns(patterns, { tags: ["release"], nowMs: NOW_MS });
    expect(recalled.map((p) => p.id)).toEqual(["release"]);
  });

  it("returns empty array when no patterns survive filtering", () => {
    const recalled = recallPatterns([pattern({ tags: ["docs"] })], {
      tags: ["release"],
      nowMs: NOW_MS,
    });
    expect(recalled).toEqual([]);
  });

  it("respects minScore", () => {
    const patterns = [
      pattern({
        id: "stale",
        count: 2,
        successCount: 0,
        failureCount: 2,
        lastUsedTs: new Date(NOW_MS - 365 * DAY_MS).toISOString(),
      }),
    ];
    const recalled = recallPatterns(patterns, { minScore: 1, nowMs: NOW_MS });
    expect(recalled).toEqual([]);
  });
});
