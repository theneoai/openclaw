import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { contextSignature } from "./sig.js";
import { HermesStore } from "./store.js";

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "openclaw-hermes-store-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe("hermes/store", () => {
  it("creates the workspace dir on first use", async () => {
    const workspaceDir = await makeTempDir();
    const baseDir = await makeTempDir();
    const store = new HermesStore(workspaceDir, baseDir);
    await store.recordInteraction({
      context: "ctx",
      action: "act",
    });
    const stat = await fs.stat(store.paths.workspaceDir);
    expect(stat.isDirectory()).toBe(true);
  });

  it("appends a JSONL line per interaction with a stable context signature", async () => {
    const workspaceDir = await makeTempDir();
    const baseDir = await makeTempDir();
    const store = new HermesStore(workspaceDir, baseDir);
    await store.recordInteraction({ context: "Bump version!", action: "publish" });
    const log = await store.readInteractions();
    expect(log).toHaveLength(1);
    expect(log[0].contextSig).toBe(contextSignature("Bump version!"));
  });

  it("readInteractions returns [] when log file does not yet exist", async () => {
    const workspaceDir = await makeTempDir();
    const baseDir = await makeTempDir();
    const store = new HermesStore(workspaceDir, baseDir);
    expect(await store.readInteractions()).toEqual([]);
  });

  it("readState returns a fresh empty state when no state file exists", async () => {
    const workspaceDir = await makeTempDir();
    const baseDir = await makeTempDir();
    const store = new HermesStore(workspaceDir, baseDir);
    const state = await store.readState();
    expect(state.version).toBe(1);
    expect(state.patterns).toEqual([]);
    expect(state.interactionCount).toBe(0);
  });

  it("writeState then readState round-trips", async () => {
    const workspaceDir = await makeTempDir();
    const baseDir = await makeTempDir();
    const store = new HermesStore(workspaceDir, baseDir);
    const written = await store.upsertPatterns(
      [
        {
          id: "abc",
          contextPattern: "ctx",
          action: "act",
          count: 3,
          successCount: 2,
          failureCount: 1,
          lastUsedTs: "2026-05-01T00:00:00.000Z",
          examples: [],
          tags: ["release"],
        },
      ],
      3,
    );
    const read = await store.readState();
    expect(read.patterns).toHaveLength(1);
    expect(read.patterns[0].id).toBe("abc");
    expect(read.interactionCount).toBe(written.interactionCount);
    expect(read.lastDistilledTs).toBeTruthy();
  });

  it("clear removes all stored data", async () => {
    const workspaceDir = await makeTempDir();
    const baseDir = await makeTempDir();
    const store = new HermesStore(workspaceDir, baseDir);
    await store.recordInteraction({ context: "ctx", action: "act" });
    await store.clear();
    expect(await store.readInteractions()).toEqual([]);
    expect((await store.readState()).interactionCount).toBe(0);
  });
});
