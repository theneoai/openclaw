---
name: hermes
description: "Self-evolving learning loop for OpenClaw agents. Use when: (1) the user asks the agent to remember what worked / didn't in this workspace, (2) you want to record an outcome of a recent action so future runs benefit, (3) you need to inspect or reset the agent's distilled patterns. NOT for: arbitrary memory storage of facts (use MEMORY.md / memory_search instead), cross-workspace learning (Hermes is workspace-scoped by design), real-time RAG over big corpora."
metadata: { "openclaw": { "emoji": "🦉", "requires": { "bins": [] } } }
---

# Hermes — self-evolving agent

Hermes is a thin learning loop layered on top of an OpenClaw agent. It records what the agent tried and how it turned out, distils repeated `(context → action)` shapes into reusable patterns, and surfaces the strongest patterns into the next run's system prompt. The agent gets sharper the more it is used.

Source: `src/agents/hermes/` (entrypoint `src/agents/hermes/index.ts:1`).

## Concepts

- **Interaction**: one `{ context, action, outcome }` record. Append-only JSONL.
- **Pattern**: a distilled cluster of similar interactions with an aggregate score.
- **Score**: smoothed success rate × log(1 + count) × recency decay (half-life 30d).
- **Workspace-scoped**: state lives at `<stateDir>/hermes/<workspaceHash>/` so a Telegram-bot workspace and a code-review workspace keep separate libraries.

## When to record

After the agent finishes a unit of work whose success/failure is known, call:

```ts
import { HermesAgent } from "openclaw/agents/hermes";

const hermes = new HermesAgent({ workspaceDir });
await hermes.record({
  context: "user asked to bump the patch version and tag a release",
  action: "ran scripts/release-check.ts then npm publish with otp",
  outcome: "success",
  tags: ["release"],
});
```

Outcomes: `"success" | "failure" | "unknown"`. Use `unknown` when you genuinely cannot tell — Hermes uses Bayesian smoothing so unknown entries don't poison the success rate.

## When to recall

At the start of a run, ask Hermes for the patterns most relevant to the current request and append them to the agent's system prompt:

```ts
const section = await hermes.buildPromptSection({
  context: incomingMessage,
  limit: 5,
});
// pass `section` into buildAgentSystemPrompt as part of `extraSystemPrompt`
// or as a `workspaceNotes` entry.
```

`buildPromptSection` returns an empty string when there's nothing useful to surface, so it's safe to concatenate unconditionally.

## When to inspect / reset

```ts
const stats = await hermes.stats();
// { interactions, patterns, lastDistilledTs }

await hermes.distill(); // force re-distill from the full log
await hermes.reset(); // wipe this workspace's Hermes data
```

## Design notes (read before extending)

- Storage is plain files (JSONL + JSON), no SQLite, no embeddings — works in any sandbox with a writable state dir.
- Distillation runs automatically every 5 recorded interactions (`distillEvery` is configurable). It's a pure function of the log, so deleting `state.json` is always safe.
- Context similarity uses Jaccard on tokens with stopwords removed. Cheap and deterministic; if a workspace wants semantic clustering, layer the existing `MemorySearchManager` (`src/memory/index.ts`) over the same log.
- Hermes is workspace-scoped on purpose. Don't share state across workspaces — patterns are typically genre-specific and cross-pollination produces noise.

## Don'ts

- Don't record PII or secrets in `context`/`notes`. The log is plaintext on disk.
- Don't use Hermes to remember **facts** ("the API key is X"). That's `MEMORY.md` territory. Hermes is for behaviour.
- Don't bypass the `record()` API to write the JSONL directly — `contextSig` has to stay consistent or distillation will mis-cluster.
