import { describe, expect, it } from "vitest";
import {
  DEFAULT_SCORING,
  rankPatterns,
  recencyMultiplier,
  scorePattern,
  smoothedSuccessRate,
} from "./scoring.js";
import type { HermesPattern } from "./types.js";

const NOW_MS = Date.UTC(2026, 4, 1, 0, 0, 0);
const DAY_MS = 24 * 60 * 60 * 1000;

function makePattern(overrides: Partial<HermesPattern> = {}): HermesPattern {
  return {
    id: "p1",
    contextPattern: "bump version",
    action: "ran release-check then publish",
    count: 1,
    successCount: 1,
    failureCount: 0,
    lastUsedTs: new Date(NOW_MS).toISOString(),
    examples: [],
    tags: [],
    ...overrides,
  };
}

describe("hermes/scoring", () => {
  describe("smoothedSuccessRate", () => {
    it("pulls early estimates toward 0.5 (Laplace prior)", () => {
      // 1/1 with the default Beta(1,1) prior should be 2/3, not 1.
      expect(smoothedSuccessRate(1, 0)).toBeCloseTo(2 / 3, 5);
    });

    it("approaches the empirical rate as evidence grows", () => {
      const rate = smoothedSuccessRate(99, 1);
      expect(rate).toBeGreaterThan(0.95);
      expect(rate).toBeLessThan(1);
    });

    it("returns 0.5 with no evidence", () => {
      expect(smoothedSuccessRate(0, 0)).toBe(0.5);
    });
  });

  describe("recencyMultiplier", () => {
    it("returns 1 at age 0", () => {
      expect(recencyMultiplier(0)).toBe(1);
    });

    it("returns 0.5 at one half-life", () => {
      expect(recencyMultiplier(30, 30)).toBeCloseTo(0.5, 5);
    });

    it("clamps negative ages to 1", () => {
      expect(recencyMultiplier(-5)).toBe(1);
    });
  });

  describe("scorePattern", () => {
    it("rewards higher success counts", () => {
      const winner = scorePattern(makePattern({ count: 10, successCount: 9 }), NOW_MS);
      const loser = scorePattern(makePattern({ count: 10, successCount: 1 }), NOW_MS);
      expect(winner).toBeGreaterThan(loser);
    });

    it("decays with staleness", () => {
      const fresh = scorePattern(
        makePattern({ count: 10, successCount: 9, lastUsedTs: new Date(NOW_MS).toISOString() }),
        NOW_MS,
      );
      const stale = scorePattern(
        makePattern({
          count: 10,
          successCount: 9,
          lastUsedTs: new Date(NOW_MS - 90 * DAY_MS).toISOString(),
        }),
        NOW_MS,
      );
      expect(fresh).toBeGreaterThan(stale);
    });

    it("rewards more evidence at the same success rate, with diminishing returns", () => {
      const small = scorePattern(makePattern({ count: 2, successCount: 2 }), NOW_MS);
      const big = scorePattern(makePattern({ count: 50, successCount: 50 }), NOW_MS);
      const huge = scorePattern(makePattern({ count: 500, successCount: 500 }), NOW_MS);
      expect(big).toBeGreaterThan(small);
      // log growth -> the jump 50->500 is smaller than 2->50.
      expect(huge - big).toBeLessThan(big - small);
    });
  });

  describe("rankPatterns", () => {
    it("orders by score (best first) and is stable on ties", () => {
      const ranked = rankPatterns(
        [
          makePattern({ id: "b", count: 10, successCount: 9 }),
          makePattern({ id: "a", count: 10, successCount: 9 }),
          makePattern({ id: "c", count: 1, successCount: 0 }),
        ],
        NOW_MS,
        DEFAULT_SCORING,
      );
      expect(ranked[0].id === "a" || ranked[0].id === "b").toBe(true);
      expect(ranked[2].id).toBe("c");
    });
  });
});
