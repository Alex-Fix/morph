import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { PUTBACK_TTL_MS } from "../src/protocol.ts";
import { createPutbackStore, MAX_PUTBACKS, normalizePutbacks } from "../src/putback-store.ts";

const target = { tabId: 1, windowId: 2, frameId: 0 };

describe("put-back store", () => {
  it("hands a record out once", async () => {
    const store = createPutbackStore(new IDBFactory());
    await store.put("a", target);
    expect(await store.take("a")).toMatchObject(target);
    expect(await store.take("a")).toBeUndefined();
  });

  it("does not hand out an expired record", async () => {
    let now = 1000;
    const store = createPutbackStore(new IDBFactory(), () => now);
    await store.put("a", target);
    now += PUTBACK_TTL_MS + 1;
    expect(await store.take("a")).toBeUndefined();
  });

  it("restores a record that was refused, discards one on request", async () => {
    const store = createPutbackStore(new IDBFactory());
    await store.put("a", target);
    const record = await store.take("a");
    expect(record).toBeDefined();
    if (record !== undefined) await store.restore("a", record);
    await store.discard("a");
    expect(await store.take("a")).toBeUndefined();
  });

  it("keeps the database shared between two stores, so a sleeping worker loses nothing", async () => {
    const factory = new IDBFactory();
    await createPutbackStore(factory).put("a", target);
    expect(await createPutbackStore(factory).take("a")).toMatchObject(target);
  });

  it("drops the oldest records past the cap", async () => {
    let now = 1000;
    const store = createPutbackStore(new IDBFactory(), () => now);
    for (let i = 0; i <= MAX_PUTBACKS; i++) {
      await store.put(`id${String(i)}`, target);
      now += 10;
    }
    expect(await store.take("id0")).toBeUndefined();
    expect(await store.take(`id${String(MAX_PUTBACKS)}`)).toBeDefined();
  });

  it("holds no content: only numbers", async () => {
    const factory = new IDBFactory();
    await createPutbackStore(factory).put("a", target);
    const raw = await new Promise<unknown>((resolve) => {
      const open = factory.open("morph-extension");
      open.onsuccess = () => {
        const get = open.result.transaction("kv").objectStore("kv").get("putbacks");
        get.onsuccess = () => {
          resolve(get.result);
        };
      };
    });
    expect(Object.keys((raw as Record<string, object>).a ?? {}).sort()).toEqual([
      "frameId",
      "tabId",
      "until",
      "windowId",
    ]);
  });

  it("normalizes anything unexpected away", () => {
    expect(normalizePutbacks(null, 0)).toEqual({});
    expect(normalizePutbacks({ a: { tabId: "x", windowId: 1, frameId: 0, until: 9 } }, 0)).toEqual({});
    expect(normalizePutbacks({ a: { tabId: 1, windowId: 1, frameId: 0, until: 5 } }, 10)).toEqual({});
    expect(normalizePutbacks({ a: 3 }, 0)).toEqual({});
  });
});
