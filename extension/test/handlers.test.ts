import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHandlers, type Deps } from "../src/handlers.ts";
import { LOCAL_ORIGIN } from "../src/origins.ts";
import type { ImageReaders } from "../src/image-read.ts";
import { DEFAULT_SETTINGS, type Settings } from "../src/settings.ts";
import { createPayloadStore } from "../src/store.ts";
import { PNG, toBase64 } from "./helpers.ts";

const ORIGIN = "https://morph.alexfix.dev";

function setup(
  over: {
    settings?: Settings;
    dev?: boolean;
    readers?: Partial<ImageReaders>;
    newId?: () => string;
    openFails?: boolean;
  } = {},
) {
  const opened: { url: string; openIn: string; tabId: number | undefined }[] = [];
  const remembered: string[] = [];
  const resets: number[] = [];
  const deps: Deps = {
    localMorph: over.dev === true ? LOCAL_ORIGIN : undefined,
    morphOrigin: ORIGIN,
    store: createPayloadStore(new IDBFactory()),
    loadSettings: () => Promise.resolve(over.settings ?? DEFAULT_SETTINGS),
    readers: () => ({
      fetchImage: () => Promise.resolve(undefined),
      hasHostPermission: () => Promise.resolve(false),
      readInPage: () => Promise.resolve(undefined),
      ...over.readers,
    }),
    resetPanel: (tabId) => {
      resets.push(tabId);
      return Promise.resolve();
    },
    open: (url, openIn, tabId) => {
      if (over.openFails === true) return Promise.reject(new Error("tabs.create failed"));
      opened.push({ url, openIn, tabId });
      return Promise.resolve(openIn === "panel" ? "panel" : "tab");
    },
    remember: (id) => {
      remembered.push(id);
      return Promise.resolve();
    },
    newId: over.newId ?? (() => "A".repeat(22)),
  };
  return { deps, handlers: createHandlers(deps), opened, remembered, resets };
}

const take = (id: string) => ({ v: 1, type: "morph.take", id });

describe("context menu click on text", () => {
  it("stores the selection, opens Morph with the id and tool, and Morph takes it once", async () => {
    const { handlers, opened, remembered } = setup();
    await handlers.onMenuClick(
      { menuItemId: "text-json", selectionText: '{"a":1}', pageUrl: "https://docs.example.com/x?secret=1" },
      7,
    );
    expect(opened).toEqual([{ url: `${ORIGIN}/open#x=${"A".repeat(22)}&tool=json`, openIn: "panel", tabId: 7 }]);
    expect(opened[0]?.url).not.toContain("secret");
    expect(remembered).toEqual(["json"]);

    const first = await handlers.onExternalMessage(take("A".repeat(22)), ORIGIN);
    expect(first).toEqual({
      ok: true,
      v: 1,
      kind: "text",
      text: '{"a":1}',
      tool: "json",
      source: { host: "docs.example.com" },
    });
    expect(await handlers.onExternalMessage(take("A".repeat(22)), ORIGIN)).toEqual({ ok: false, v: 1, error: "gone" });
  });

  it("opens a tab when the setting says so", async () => {
    const { handlers, opened } = setup({ settings: { ...DEFAULT_SETTINGS, openIn: "tab" } });
    await handlers.onMenuClick({ menuItemId: "text-hash", selectionText: "x" }, 1);
    expect(opened[0]?.openIn).toBe("tab");
  });

  it("'Open in Morph…' names no tool, so Morph shows its picker", async () => {
    const { handlers, opened, remembered } = setup();
    await handlers.onMenuClick({ menuItemId: "text-open", selectionText: "x" }, 1);
    expect(opened[0]?.url).toBe(`${ORIGIN}/open#x=${"A".repeat(22)}`);
    expect(remembered).toEqual([]);
  });

  it("answers too_large for a selection over 5 MB", async () => {
    const { handlers } = setup();
    await handlers.onMenuClick({ menuItemId: "text-json", selectionText: "a".repeat(5_000_001) }, 1);
    expect(await handlers.onExternalMessage(take("A".repeat(22)), ORIGIN)).toEqual({
      ok: false,
      v: 1,
      error: "too_large",
    });
  });

  it("ignores an unknown menu item", async () => {
    const { handlers, opened } = setup();
    await handlers.onMenuClick({ menuItemId: "other", selectionText: "x" }, 1);
    expect(opened).toEqual([]);
  });
});

describe("context menu click on an image", () => {
  it("round-trips a data: image", async () => {
    const { handlers, opened } = setup();
    await handlers.onMenuClick(
      { menuItemId: "image-bgremove", srcUrl: `data:image/png;base64,${toBase64(PNG)}`, pageUrl: "https://a.test/p" },
      3,
    );
    expect(opened[0]?.url).toBe(`${ORIGIN}/open#x=${"A".repeat(22)}&tool=bgremove`);
    expect(await handlers.onExternalMessage(take("A".repeat(22)), ORIGIN)).toEqual({
      ok: true,
      v: 1,
      kind: "image",
      mime: "image/png",
      base64: toBase64(PNG),
      name: "image.png",
      tool: "bgremove",
      source: { host: "a.test" },
    });
  });

  it("opens Morph before a slow image is read, and a take that comes early waits for it", async () => {
    let release: (bytes: Uint8Array) => void = () => undefined;
    const slow = new Promise<Uint8Array>((resolve) => {
      release = resolve;
    });
    const { handlers, opened } = setup({ readers: { fetchImage: () => slow } });
    const click = handlers.onMenuClick({ menuItemId: "image-ocr", srcUrl: "https://a.test/x.png" }, 3);
    await vi.waitFor(() => {
      expect(opened).toHaveLength(1);
    });
    expect(opened[0]?.url).toContain("&tool=ocr");
    let answered = false;
    const answer = handlers.onExternalMessage(take("A".repeat(22)), ORIGIN).then((r) => {
      answered = true;
      return r;
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(answered).toBe(false);
    release(PNG);
    expect(await answer).toMatchObject({ ok: true, kind: "image", mime: "image/png" });
    await click;
  });

  it("stores the unreadable marker when nothing can read the image", async () => {
    const { handlers } = setup();
    await handlers.onMenuClick({ menuItemId: "image-open", srcUrl: "https://a.test/x.png" }, 3);
    expect(await handlers.onExternalMessage(take("A".repeat(22)), ORIGIN)).toEqual({
      ok: false,
      v: 1,
      error: "unreadable",
    });
  });
});

describe("external messages", () => {
  async function withPayload(dev = false) {
    const s = setup({ dev });
    await s.handlers.onMenuClick({ menuItemId: "text-json", selectionText: "secret" }, 1);
    return s;
  }

  it("gives nothing to a page that is not Morph, and does not burn the payload", async () => {
    const { handlers } = await withPayload();
    for (const origin of [
      "https://morph.alexfix.dev.evil.com",
      "http://morph.alexfix.dev",
      "http://127.0.0.1:4200",
      undefined,
    ]) {
      expect(await handlers.onExternalMessage(take("A".repeat(22)), origin)).toBeUndefined();
    }
    expect(await handlers.onExternalMessage(take("A".repeat(22)), ORIGIN)).toMatchObject({ ok: true, text: "secret" });
  });

  it("serves a local Morph only in the development build", async () => {
    const { handlers } = await withPayload(true);
    expect(await handlers.onExternalMessage(take("A".repeat(22)), "http://127.0.0.1:4310")).toMatchObject({ ok: true });
  });

  it("answers an unknown id with gone and a bad message with unsupported", async () => {
    const { handlers } = await withPayload();
    expect(await handlers.onExternalMessage(take("B".repeat(22)), ORIGIN)).toEqual({ ok: false, v: 1, error: "gone" });
    expect(await handlers.onExternalMessage({ v: 2, type: "morph.take", id: "A".repeat(22) }, ORIGIN)).toEqual({
      ok: false,
      v: 1,
      error: "unsupported",
    });
    // The bad message did not use up the payload.
    expect(await handlers.onExternalMessage(take("A".repeat(22)), ORIGIN)).toMatchObject({ ok: true });
  });
});

describe("toolbar and omnibox", () => {
  it("the toolbar button opens Morph's home", async () => {
    const { handlers, opened } = setup();
    await handlers.onActionClicked(5);
    expect(opened).toEqual([{ url: `${ORIGIN}/`, openIn: "panel", tabId: 5 }]);
  });

  it("a tool name alone opens the tool's page", async () => {
    const { handlers, opened, remembered } = setup();
    await handlers.onOmniboxEntered("json", false, 5);
    expect(opened).toEqual([{ url: `${ORIGIN}/json`, openIn: "panel", tabId: 5 }]);
    expect(remembered).toEqual(["json"]);
  });

  it("a tool name and text hands the text over like a selection", async () => {
    const { handlers, opened } = setup();
    await handlers.onOmniboxEntered("jwt eyJhbGci.e30.x", false, 5);
    expect(opened[0]?.url).toBe(`${ORIGIN}/open#x=${"A".repeat(22)}&tool=hash`);
    expect(await handlers.onExternalMessage(take("A".repeat(22)), ORIGIN)).toMatchObject({
      text: "eyJhbGci.e30.x",
      tool: "hash",
    });
  });

  it("Shift or Alt+Enter opens a tab", async () => {
    const { handlers, opened } = setup();
    await handlers.onOmniboxEntered("qr", true, 5);
    expect(opened[0]).toMatchObject({ url: `${ORIGIN}/qr`, openIn: "tab" });
  });

  it("no matching tool opens the picker with the text", async () => {
    const { handlers, opened } = setup();
    await handlers.onOmniboxEntered("zzzz hello", false, 5);
    expect(opened[0]?.url).toBe(`${ORIGIN}/open#x=${"A".repeat(22)}`);
  });
});

describe("lifetime of a payload", () => {
  const TTL = 2 * 60 * 1000;
  const fakeTimeouts = () => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

  it("schedules a sweep and the panel reset for just after the lifetime", async () => {
    fakeTimeouts();
    const { deps, handlers, resets } = setup();
    const sweep = vi.spyOn(deps.store, "sweep");
    await handlers.onMenuClick({ menuItemId: "text-json", selectionText: "x" }, 7);
    expect(sweep).not.toHaveBeenCalled();
    vi.advanceTimersByTime(TTL);
    expect(sweep).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(sweep).toHaveBeenCalledTimes(1);
    expect(resets).toEqual([7]);
  });

  it("deletes the one id when opening fails, and the content with it", async () => {
    const { deps, handlers } = setup({ openFails: true });
    await expect(handlers.onMenuClick({ menuItemId: "text-json", selectionText: "secret" }, 7)).rejects.toThrow();
    expect(await deps.store.take("A".repeat(22))).toBeUndefined();
  });

  it("puts the panel back on Morph's home once the id is taken, and only once", async () => {
    const { handlers, resets } = setup();
    await handlers.onMenuClick({ menuItemId: "text-json", selectionText: "x" }, 7);
    expect(resets).toEqual([]);
    const answer = await handlers.onExternalMessage(take("A".repeat(22)), ORIGIN);
    expect(answer).toEqual({ ok: true, v: 1, kind: "text", text: "x", tool: "json" });
    expect(JSON.stringify(answer)).not.toContain("panelTabId");
    expect(resets).toEqual([7]);
    await handlers.onExternalMessage(take("A".repeat(22)), ORIGIN);
    expect(resets).toEqual([7]);
  });

  it("does not reset a tab that a newer id has taken over", async () => {
    const ids = ["A".repeat(22), "B".repeat(22)];
    const { handlers, resets } = setup({ newId: () => ids.shift() ?? "C".repeat(22) });
    await handlers.onMenuClick({ menuItemId: "text-json", selectionText: "one" }, 7);
    await handlers.onMenuClick({ menuItemId: "text-json", selectionText: "two" }, 7);
    await handlers.onExternalMessage(take("A".repeat(22)), ORIGIN);
    expect(resets).toEqual([]);
    await handlers.onExternalMessage(take("B".repeat(22)), ORIGIN);
    expect(resets).toEqual([7]);
  });

  it("does not touch a panel when Morph opens in a tab", async () => {
    const { handlers, resets } = setup({ settings: { ...DEFAULT_SETTINGS, openIn: "tab" } });
    await handlers.onMenuClick({ menuItemId: "text-json", selectionText: "x" }, 7);
    await handlers.onExternalMessage(take("A".repeat(22)), ORIGIN);
    expect(resets).toEqual([]);
  });
});

describe("image read timeout", () => {
  it("aborts the request after 20 seconds and stores unreadable", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let signal: AbortSignal | undefined;
    const { handlers } = setup({
      readers: {
        fetchImage: (_url, _credentials, s) => {
          signal = s;
          return new Promise(() => undefined);
        },
      },
    });
    const click = handlers.onMenuClick({ menuItemId: "image-ocr", srcUrl: "https://a.test/x.png" }, 3);
    await vi.waitFor(() => {
      expect(signal).toBeDefined();
    });
    expect(signal?.aborted).toBe(false);
    vi.advanceTimersByTime(IMAGE_READ_TIMEOUT_MS);
    expect(signal?.aborted).toBe(true);
    await click;
    vi.useRealTimers();
    expect(await handlers.onExternalMessage(take("A".repeat(22)), ORIGIN)).toEqual({
      ok: false,
      v: 1,
      error: "unreadable",
    });
  });
});

describe("the click's gesture", () => {
  it("opens Morph in the same turn as the click once the settings are in memory", () => {
    const { handlers, opened, deps } = setup();
    handlers.setSettings({ ...DEFAULT_SETTINGS, openIn: "tab" });
    const slow = vi.spyOn(deps, "loadSettings");
    void handlers.onMenuClick({ menuItemId: "text-json", selectionText: "x" }, 7);
    // No await before this line: open() was already called, with the cached setting.
    expect(opened).toEqual([{ url: expect.stringContaining("/open#x=") as string, openIn: "tab", tabId: 7 }]);
    expect(slow).not.toHaveBeenCalled();
    void handlers.onOmniboxEntered("json", false, 7);
    expect(slow).not.toHaveBeenCalled();
  });

  it("reads the settings once when nothing is cached yet, then keeps them", async () => {
    const { handlers, deps } = setup();
    const load = vi.spyOn(deps, "loadSettings");
    await handlers.onMenuClick({ menuItemId: "text-json", selectionText: "x" }, 7);
    await handlers.onActionClicked(7);
    expect(load).toHaveBeenCalledTimes(1);
  });
});

import { IMAGE_READ_TIMEOUT_MS } from "../src/handlers.ts";

beforeEach(() => {
  vi.useRealTimers();
});
