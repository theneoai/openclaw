import { createHash } from "node:crypto";

const STOPWORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "but",
  "by",
  "for",
  "from",
  "has",
  "have",
  "i",
  "if",
  "in",
  "into",
  "is",
  "it",
  "its",
  "of",
  "on",
  "or",
  "our",
  "so",
  "that",
  "the",
  "their",
  "them",
  "they",
  "this",
  "to",
  "was",
  "we",
  "were",
  "what",
  "which",
  "with",
  "you",
  "your",
]);

/**
 * Reduce a free-form context string to a stable signature.
 *
 * Two interactions with the same intent should hash to the same signature
 * so they cluster together when distilled. We do this very cheaply: lowercase,
 * strip punctuation, drop stopwords, sort the remaining tokens, and hash.
 *
 * This is intentionally simpler than embeddings — it's deterministic, has no
 * runtime dependencies, and is good enough to merge near-identical contexts.
 * Distillation can do a richer pass later if a real similarity model is wired.
 */
export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 1 && !STOPWORDS.has(token));
}

export function contextSignature(context: string): string {
  const tokens = tokenize(context);
  if (tokens.length === 0) {
    return createHash("sha256").update(context.trim().toLowerCase()).digest("hex").slice(0, 16);
  }
  const canonical = [...new Set(tokens)].toSorted().join(" ");
  return createHash("sha256").update(canonical).digest("hex").slice(0, 16);
}

/**
 * Jaccard similarity between two contexts on their token sets.
 * 0 = unrelated, 1 = identical token sets.
 */
export function contextSimilarity(a: string, b: string): number {
  const tokensA = new Set(tokenize(a));
  const tokensB = new Set(tokenize(b));
  if (tokensA.size === 0 && tokensB.size === 0) {
    return 0;
  }
  let intersection = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) {
      intersection += 1;
    }
  }
  const union = tokensA.size + tokensB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}
