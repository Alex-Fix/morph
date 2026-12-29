import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCleanUp } from "../src/clean-up.ts";
import { buildTextPayload, entered } from "../src/payload.ts";
import { handOver } from "../src/popup/hand-over.ts";
import { PAYLOAD_TTL_MS } from "../src/protocol.ts";
import { createPayloadStore } from "../src/store.ts";

const stored = entered(buildTextPayload("secret", { tool: "json" }));

describe("content that Morph never takes", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** The popup and the worker have a connection each to one database. */
  function setup() {
    const factory = new IDBFactory();
    const expired: string[] = [];
    const worker = createPayloadStore(factory);
    const cleanUp = createCleanUp(worker, (_stored, id) => expired.push(id));
    return { popup: createPayloadStore(factory), worker, cleanUp, expired };
  }

  it("is deleted on time when the popup stored it and the worker stays awake", async () => {
    const { popup, worker, cleanUp, expired } = setup();
    // The worker started before, with nothing to do.
    await cleanUp();
    expect(vi.getTimerCount()).toBe(0);
    let told: Promise<void> | undefined;
    await handOver(stored, "panel", 5, {
      store: popup,
      newId: () => "a",
      morphOrigin: "https://morph.test",
      open: () => Promise.resolve("panel"),
      stored: () => {
        told = cleanUp();
      },
      remember: () => Promise.resolve(),
    });
    await told;
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(PAYLOAD_TTL_MS);
    expect(expired).toEqual([]);
    vi.advanceTimersByTime(1000);
    await vi.waitFor(() => {
      expect(expired).toEqual(["a"]);
    });
    expect(await worker.sweep()).toEqual({ removed: 0, next: undefined });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("is deleted on time by a worker that starts while it still waits, each piece when it expires", async () => {
    const { popup, cleanUp, expired } = setup();
    await popup.put("a", stored);
    vi.advanceTimersByTime(60_000);
    await popup.put("b", stored);
    await cleanUp();
    await cleanUp();
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(PAYLOAD_TTL_MS - 60_000 + 1000);
    await vi.waitFor(() => {
      expect(expired).toEqual(["a"]);
      expect(vi.getTimerCount()).toBe(1);
    });
    vi.advanceTimersByTime(60_000);
    await vi.waitFor(() => {
      expect(expired).toEqual(["a", "b"]);
    });
  });
});
