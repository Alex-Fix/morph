import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDBFactory, IDBObjectStore } from "fake-indexeddb";
import { PAYLOAD_TTL_MS } from "../src/protocol.ts";
import { newId } from "../src/ids.ts";
import { createPayloadStore } from "../src/store.ts";
import type { Stored } from "../src/payload.ts";

const text: Stored = { kind: "text", text: "hello", tool: "json" };

describe("one-time payload store", () => {
  let clock = 1_000_000;
  let store: ReturnType<typeof createPayloadStore>;
  beforeEach(() => {
    clock = 1_000_000;
    store = createPayloadStore(new IDBFactory(), () => clock);
  });

  it("returns a payload once and then it is gone", async () => {
    await store.put("a", text);
    expect(await store.take("a")).toEqual(text);
    expect(await store.take("a")).toBeUndefined();
  });

  it("says whether a payload still waits, without using it up", async () => {
    await store.put("a", text);
    expect(await store.has("a")).toBe(true);
    clock += PAYLOAD_TTL_MS + 1;
    expect(await store.has("a")).toBe(false);
    clock -= 1;
    expect(await store.take("a")).toEqual(text);
    expect(await store.has("a")).toBe(false);
  });

  it("does not know an id it never saw", async () => {
    expect(await store.take("nope")).toBeUndefined();
  });

  it("keeps bytes of an image intact", async () => {
    const bytes = Uint8Array.from([1, 2, 3]).buffer;
    await store.put("img", { kind: "image", mime: "image/png", bytes });
    const taken = await store.take("img");
    expect(taken?.kind === "image" && [...new Uint8Array(taken.bytes)]).toEqual([1, 2, 3]);
  });

  it("still serves a payload at exactly two minutes, and not after", async () => {
    await store.put("a", text);
    await store.put("b", text);
    clock += PAYLOAD_TTL_MS;
    expect(await store.take("a")).toEqual(text);
    clock += 1;
    expect(await store.take("b")).toBeUndefined();
  });

  it("deletes an expired payload when it is asked for", async () => {
    await store.put("a", text);
    clock += PAYLOAD_TTL_MS + 1;
    expect(await store.take("a")).toBeUndefined();
    clock -= PAYLOAD_TTL_MS + 1;
    expect(await store.take("a")).toBeUndefined();
  });

  it("sweeps only the expired ones", async () => {
    await store.put("old", text);
    clock += PAYLOAD_TTL_MS + 1;
    await store.put("new", text);
    clock += 1000;
    expect(await store.sweep()).toEqual({ removed: 1, next: PAYLOAD_TTL_MS - 1000 });
    expect(await store.take("old")).toBeUndefined();
    expect(await store.take("new")).toEqual(text);
    expect(await store.sweep()).toEqual({ removed: 0, next: undefined });
  });

  it("deletes the row even when the take transaction fails, and answers as gone", async () => {
    await store.put("a", text);
    const spy = vi.spyOn(IDBObjectStore.prototype, "get").mockImplementationOnce(() => {
      throw new Error("boom");
    });
    expect(await store.take("a")).toBeUndefined();
    spy.mockRestore();
    // Not expired, so a surviving row would be served now.
    expect(await store.take("a")).toBeUndefined();
  });

  it("discards one id and leaves the others", async () => {
    await store.put("a", text);
    await store.put("b", text);
    await store.discard("a");
    await store.discard("never-there");
    expect(await store.take("a")).toBeUndefined();
    expect(await store.take("b")).toEqual(text);
  });

  it("two takes at the same time yield one payload", async () => {
    await store.put("a", text);
    const results = await Promise.all([store.take("a"), store.take("a")]);
    expect(results.filter((r) => r !== undefined)).toHaveLength(1);
  });
});

describe("ids", () => {
  it("are 22 base64url characters and differ", () => {
    const a = newId();
    expect(a).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(newId()).not.toBe(a);
  });
  it("encode 16 random bytes", () => {
    expect(newId((bytes) => bytes.fill(0xff))).toBe("_____________________w");
  });
});
