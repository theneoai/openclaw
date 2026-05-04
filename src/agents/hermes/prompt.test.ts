import { describe, expect, it } from "vitest";
import { buildHermesSection } from "./prompt.js";
import type { HermesPattern } from "./types.js";

function pattern(p: Partial<HermesPattern>): HermesPattern {
  return {
    id: "p1",
    contextPattern: "publish release",
    action: "run release-check then npm publish",
    count: 5,
    successCount: 4,
    failureCount: 1,
    lastUsedTs: "2026-05-01T00:00:00.000Z",
    examples: [],
    tags: [],
    ...p,
  };
}

describe("hermes/prompt", () => {
  it("returns empty string when there are no patterns", () => {
    expect(buildHermesSection([])).toBe("");
  });

  it("renders a Markdown section with header, preamble and bullets", () => {
    const out = buildHermesSection([pattern({})]);
    expect(out).toContain("## Learned Patterns (Hermes)");
    expect(out).toContain("- when publish release -> run release-check then npm publish");
    expect(out).toContain("success 4/5");
  });

  it("includes tags in square brackets when present", () => {
    const out = buildHermesSection([pattern({ tags: ["release", "npm"] })]);
    expect(out).toContain("[release,npm]");
  });

  it("truncates very long context/action and notes elision when over maxLines", () => {
    const longContext = "x".repeat(500);
    const out = buildHermesSection(
      [
        pattern({ id: "a", contextPattern: longContext }),
        pattern({ id: "b" }),
        pattern({ id: "c" }),
      ],
      { maxLines: 1 },
    );
    expect(out).toContain("…");
    expect(out).toContain("(+2 more lower-ranked patterns elided)");
  });

  it("respects a custom preamble", () => {
    const out = buildHermesSection([pattern({})], { preamble: "Hermes hints:" });
    expect(out).toContain("Hermes hints:");
  });
});
