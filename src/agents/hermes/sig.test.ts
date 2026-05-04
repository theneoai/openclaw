import { describe, expect, it } from "vitest";
import { contextSignature, contextSimilarity, tokenize } from "./sig.js";

describe("hermes/sig", () => {
  describe("tokenize", () => {
    it("lowercases, strips punctuation, drops stopwords", () => {
      expect(tokenize("Bumping THE patch version!")).toEqual(["bumping", "patch", "version"]);
    });

    it("ignores single-character tokens", () => {
      expect(tokenize("a b c deploy")).toEqual(["deploy"]);
    });
  });

  describe("contextSignature", () => {
    it("is identical for synonymous orderings", () => {
      const a = contextSignature("bump version and publish");
      const b = contextSignature("publish AND bump version");
      expect(a).toBe(b);
    });

    it("differs for genuinely different intents", () => {
      const a = contextSignature("bump version and publish");
      const b = contextSignature("revert last commit and force push");
      expect(a).not.toBe(b);
    });

    it("returns a deterministic 16-char hex string for empty/stopword-only input", () => {
      const sig = contextSignature("the and of");
      expect(sig).toMatch(/^[a-f0-9]{16}$/);
    });
  });

  describe("contextSimilarity", () => {
    it("returns 1 for identical token sets ignoring order", () => {
      expect(contextSimilarity("publish version bump", "bump version publish")).toBe(1);
    });

    it("returns 0 when token sets are disjoint", () => {
      expect(contextSimilarity("publish version", "delete branch")).toBe(0);
    });

    it("falls between 0 and 1 for partial overlap", () => {
      const sim = contextSimilarity("publish version bump", "publish docs site");
      expect(sim).toBeGreaterThan(0);
      expect(sim).toBeLessThan(1);
    });
  });
});
