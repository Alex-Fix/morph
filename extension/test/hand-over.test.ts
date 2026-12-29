import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { buildTextPayload, entered } from "../src/payload.ts";
import { handOver, type HandOverDeps } from "../src/popup/hand-over.ts";
import type { OpenIn } from "../src/settings.ts";
import { createPayloadStore } from "../src/store.ts";

const ID = "A".repeat(22);
const stored = entered(buildTextPayload("length 10 km mi", { tool: "units" }));

function setup(fails = false) {
  const opened: { url: string; openIn: OpenIn; tabId: number | undefined; waiting: boolean }[] = [];
  const remembered: string[] = [];
  const told: string[] = [];
  const store = createPayloadStore(new IDBFactory());
  const deps: HandOverDeps = {
    store,
    newId: () => ID,
    morphOrigin: "https://morph.test",
    open: async (url, openIn, tabId) => {
      opened.push({ url, openIn, tabId, waiting: await store.has(ID) });
      if (fails) throw new Error("no tab");
      return "panel";
    },
    stored: () => {
      told.push("stored");
    },
    remember: (tool) => {
      remembered.push(tool);
      return Promise.resolve();
    },
  };
  return { deps, store, opened, remembered, told };
}

describe("the popup's hand-over", () => {
  it("writes the content first and opens Morph with the id and the tool name only", async () => {
    const { deps, store, opened, remembered, told } = setup();
    await handOver(stored, "panel", 5, deps);
    expect(opened).toEqual([
      { url: `https://morph.test/open#x=${ID}&tool=units`, openIn: "panel", tabId: 5, waiting: true },
    ]);
    expect(remembered).toEqual(["units"]);
    expect(told).toEqual(["stored"]);
    // The tab whose panel goes back to the home page when nobody takes the content.
    expect(await store.take(ID)).toEqual({ ...stored, panelTabId: 5 });
    expect(await store.take(ID)).toBeUndefined();
  });

  it("notes no panel for a tab, and keeps nothing when Morph did not open", async () => {
    const tab = setup();
    await handOver(stored, "tab", 5, tab.deps);
    expect(await tab.store.take(ID)).toEqual(stored);
    const { deps, store } = setup(true);
    await expect(handOver(stored, "panel", 5, deps)).rejects.toThrow("no tab");
    expect(await store.has(ID)).toBe(false);
  });
});
