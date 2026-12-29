import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFinder } from "../src/finder.ts";
import { createHandlers, type CaptureTab, type Deps } from "../src/handlers.ts";
import { LOCAL_ORIGIN } from "../src/origins.ts";
import type { ImageReaders } from "../src/image-read.ts";
import type { SettingsHint } from "../src/settings-hint.ts";
import { DEFAULT_SETTINGS, type Settings } from "../src/settings.ts";
import { createPutbackStore } from "../src/putback-store.ts";
import { createPayloadStore } from "../src/store.ts";
import type { Region } from "../src/capture.ts";
import { PNG, toBase64, message } from "./helpers.ts";

const JPEG_OR_PNG = PNG;

const ORIGIN = "https://morph.alexfix.dev";

function setup(
  over: {
    settings?: Settings;
    dev?: boolean;
    readers?: Partial<ImageReaders>;
    newId?: () => string;
    openFails?: boolean;
    captureVisible?: () => Promise<Uint8Array>;
    render?: Deps["render"];
    hint?: SettingsHint;
    handover?: string;
    activeTabId?: () => number;
    takePicker?: () => Promise<boolean>;
    armed?: boolean;
    pickerBlocked?: boolean;
    frontTab?: CaptureTab;
  } = {},
) {
  const opened: { url: string; openIn: string; tabId: number | undefined; keepPage?: boolean }[] = [];
  const remembered: string[] = [];
  const crops: { region: Region; format: string }[] = [];
  const pickers: number[] = [];
  const failed = new Set<string>();
  const dropped: [number, string][] = [];
  const armed = new Map<number, number>();
  const deps: Deps = {
    activeTabId: () => Promise.resolve(over.activeTabId?.() ?? 5),
    // Like the browser: the answer comes in a later turn.
    peekSettings: (then) => {
      queueMicrotask(() => {
        then(over.hint);
      });
    },
    panelHandover: (_tabId, then) => {
      queueMicrotask(() => {
        then(over.handover);
      });
    },
    noteFailed: (id) => {
      failed.add(id);
      return Promise.resolve();
    },
    handoverFailed: (id) => Promise.resolve(failed.has(id)),
    dropHandover: (tabId, id) => {
      dropped.push([tabId, id]);
      return Promise.resolve();
    },
    armPicker: (tabId, until) => {
      armed.set(tabId, until);
      return Promise.resolve();
    },
    takePicker: (tabId) => {
      if (over.takePicker !== undefined) return over.takePicker();
      const live = over.armed === true || armed.has(tabId);
      armed.delete(tabId);
      return Promise.resolve(live);
    },
    captureVisible: (_windowId, then) => {
      const shot = (over.captureVisible ?? (() => Promise.resolve(PNG)))();
      shot.catch(() => undefined);
      setTimeout(() => {
        then(shot);
      }, 1);
    },
    render:
      over.render ??
      ((image, region, format) => {
        if (region !== undefined) crops.push({ region, format });
        return Promise.resolve(region === undefined && format === "png" ? image : JPEG_OR_PNG);
      }),
    startPicker: (tabId, then) => {
      if (over.pickerBlocked !== true) pickers.push(tabId);
      then(over.pickerBlocked !== true);
    },
    localMorph: over.dev === true ? LOCAL_ORIGIN : undefined,
    morphOrigin: ORIGIN,
    finder: () => FINDER,
    frontTab: (then) => {
      queueMicrotask(() => {
        then(over.frontTab);
      });
    },
    store: createPayloadStore(new IDBFactory()),
    putbacks: createPutbackStore(new IDBFactory()),
    markTarget: () => Promise.resolve(false),
    pageTab: () => Promise.resolve({ windowId: 1, active: true, windowFocused: true }),
    applyPutback: () => Promise.resolve("gone"),
    focusTab: () => Promise.resolve(),
    loadSettings: () => Promise.resolve(over.settings ?? DEFAULT_SETTINGS),
    readers: () => ({
      fetchImage: () => Promise.resolve(undefined),
      hasHostPermission: () => Promise.resolve(false),
      readInPage: () => Promise.resolve(undefined),
      ...over.readers,
    }),
    sweepExpired: () => Promise.resolve(),
    open: (url, openIn, tabId, keepPage) => {
      if (over.openFails === true) return Promise.reject(new Error("tabs.create failed"));
      opened.push({ url, openIn, tabId, ...(keepPage === true ? { keepPage } : {}) });
      return Promise.resolve(openIn === "panel" ? "panel" : "tab");
    },
    openLater: () => Promise.resolve("tab"),
    readSelection: () => Promise.resolve(undefined),
    lastTool: () => Promise.resolve(undefined),
    rememberKind: () => Promise.resolve(),
    remember: (id) => {
      remembered.push(id);
      return Promise.resolve();
    },
    loadSynced: () => Promise.resolve({ pinned: [], recent: [] }),
    saveSynced: () => Promise.resolve(),
    clearSynced: () => Promise.resolve(),
    rebuildMenus: () => Promise.resolve(),
    newId: over.newId ?? (() => "A".repeat(22)),
  };
  return { deps, handlers: createHandlers(deps), opened, remembered, crops, pickers, armed, failed, dropped };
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

  // Morph (web core/extension/get-extension.ts) reads any well-formed answer as "installed"; keep one if the ping gets its own reply.
  it("answers Morph's presence check (morph.ping) and uses up nothing", async () => {
    const { handlers } = await withPayload();
    const ping = { v: 1, type: "morph.ping" };
    expect(await handlers.onExternalMessage(ping, ORIGIN)).toEqual({ ok: false, v: 1, error: "unsupported" });
    expect(await handlers.onExternalMessage(ping, "https://example.com")).toBeUndefined();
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
    await handlers.onOmniboxEntered("json", false, { id: 5, windowId: 1 });
    expect(opened).toEqual([{ url: `${ORIGIN}/json`, openIn: "panel", tabId: 5 }]);
    expect(remembered).toEqual(["json"]);
  });

  it("a tool name and text hands the text over like a selection", async () => {
    const { handlers, opened } = setup();
    await handlers.onOmniboxEntered("jwt eyJhbGci.e30.x", false, { id: 5, windowId: 1 });
    expect(opened[0]?.url).toBe(`${ORIGIN}/open#x=${"A".repeat(22)}&tool=hash`);
    expect(await handlers.onExternalMessage(take("A".repeat(22)), ORIGIN)).toMatchObject({
      text: "eyJhbGci.e30.x",
      tool: "hash",
      via: "entered",
    });
  });

  it("an amount with a unit opens the converter filled in, by fixed names, as something typed here", async () => {
    const { handlers, opened, remembered, deps } = setup();
    const rememberKind = vi.spyOn(deps, "rememberKind");
    await handlers.onOmniboxEntered("10 km to miles", false, { id: 5, windowId: 1 });
    const id = "A".repeat(22);
    expect(opened).toEqual([{ url: `${ORIGIN}/open#x=${id}&tool=units`, openIn: "panel", tabId: 5 }]);
    expect(await handlers.onExternalMessage(take(id), ORIGIN)).toEqual({
      ok: true,
      v: 1,
      kind: "text",
      text: "length 10 km mi",
      tool: "units",
      via: "entered",
    });
    // Alt+M would open every selection there.
    expect(rememberKind).not.toHaveBeenCalled();
    expect(remembered).toEqual(["units"]);
    await handlers.onOmniboxEntered("10 km", true, { id: 5, windowId: 1 });
    expect(opened[1]?.openIn).toBe("tab");
  });

  it("Alt+Enter opens a tab", async () => {
    const { handlers, opened } = setup();
    await handlers.onOmniboxEntered("qr", true, { id: 5, windowId: 1 });
    expect(opened[0]).toMatchObject({ url: `${ORIGIN}/qr`, openIn: "tab" });
  });

  it("words that all fit a job open its tab, by fixed names, and remember the tool", async () => {
    const { handlers, opened, remembered } = setup();
    await handlers.onOmniboxEntered("merge pdf", false, { id: 5, windowId: 1 });
    await handlers.onOmniboxEntered("job:pdf-merge", true, { id: 5, windowId: 1 });
    expect(opened).toEqual([
      { url: `${ORIGIN}/pdf?do=merge`, openIn: "panel", tabId: 5 },
      { url: `${ORIGIN}/pdf?do=merge`, openIn: "tab", tabId: 5 },
    ]);
    expect(remembered).toEqual(["pdf", "pdf"]);
  });

  it("no matching tool opens the picker with the text", async () => {
    const { handlers, opened } = setup();
    await handlers.onOmniboxEntered("zzzz hello", false, { id: 5, windowId: 1 });
    expect(opened[0]?.url).toBe(`${ORIGIN}/open#x=${"A".repeat(22)}`);
  });
});

describe("lifetime of a payload", () => {
  const TTL = 2 * 60 * 1000;
  const fakeTimeouts = () => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

  it("schedules a sweep for just after the lifetime", async () => {
    fakeTimeouts();
    const { deps, handlers } = setup();
    const sweep = vi.spyOn(deps, "sweepExpired");
    await handlers.onMenuClick({ menuItemId: "text-json", selectionText: "x" }, 7);
    expect(sweep).not.toHaveBeenCalled();
    vi.advanceTimersByTime(TTL);
    expect(sweep).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(sweep).toHaveBeenCalledTimes(1);
  });

  it("deletes the one id when opening fails, and the content with it", async () => {
    const { deps, handlers } = setup({ openFails: true });
    await expect(handlers.onMenuClick({ menuItemId: "text-json", selectionText: "secret" }, 7)).rejects.toThrow();
    expect(await deps.store.take("A".repeat(22))).toBeUndefined();
  });

  it("changes nothing about the panel when Morph takes the payload (a new address would reload it)", async () => {
    const { deps, handlers, opened } = setup();
    const sweep = vi.spyOn(deps, "sweepExpired");
    await handlers.onMenuClick({ menuItemId: "text-json", selectionText: "x" }, 7);
    const answer = await handlers.onExternalMessage(take("A".repeat(22)), ORIGIN);
    expect(answer).toEqual({ ok: true, v: 1, kind: "text", text: "x", tool: "json" });
    expect(JSON.stringify(answer)).not.toContain("panelTabId");
    expect(opened).toHaveLength(1);
    expect(sweep).not.toHaveBeenCalled();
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

describe("actions on the page in front (#315)", () => {
  const url = "https://shop.example.com/cart?token=secret";
  const known = { id: 5, windowId: 2 };
  const front = { ...known, url };
  const id = "A".repeat(22);

  it("Enter on a screenshot starts the picker, or captures the visible area, and names the host only", async () => {
    const { handlers, opened, pickers } = setup({ frontTab: front });
    await handlers.onOmniboxEntered("screenshot", true, known);
    expect(pickers).toEqual([5]);
    expect(opened).toEqual([]);
    await handlers.onOmniboxEntered("action:capture-visible", true, known);
    // Captures follow "Open in", also with Alt+Enter.
    expect(opened).toEqual([{ url: `${ORIGIN}/open#x=${id}`, openIn: "panel", tabId: 5 }]);
    expect(await handlers.onExternalMessage(take(id), ORIGIN)).toMatchObject({
      kind: "image",
      source: { host: "shop.example.com" },
    });
  });

  it("sends the page's address to the QR tool, never in Morph's address", async () => {
    const { handlers, opened } = setup({ frontTab: front });
    await handlers.onOmniboxEntered("qr code of this page", false, known);
    expect(opened).toEqual([{ url: `${ORIGIN}/open#x=${id}&tool=qr`, openIn: "panel", tabId: 5 }]);
    expect(await handlers.onExternalMessage(take(id), ORIGIN)).toMatchObject({ text: url, tool: "qr", via: "page" });
    await handlers.onOmniboxEntered("action:qr-page", true, known);
    expect(opened[1]?.openIn).toBe("tab");
  });

  it.each([{ ...known, url: "chrome://settings/" }, { ...known, url: undefined }, { ...front, id: 9 }, undefined])(
    "sends nothing for a page without a web address, or another tab: %j",
    async (tab) => {
      const { handlers, opened, remembered } = setup(tab === undefined ? {} : { frontTab: tab });
      // The popup knows the origin only: that is never made into a QR code.
      await handlers.onPageAction("qr-page", { ...known, url: "https://shop.example.com" });
      expect(opened[0]?.url).toBe(`${ORIGIN}/open#x=${id}`);
      expect(remembered).toEqual([]);
      expect(await handlers.onExternalMessage(take(id), ORIGIN)).toEqual({ ok: false, v: 1, error: "unsupported" });
    },
  );

  it("shows Morph's blocked state when the picker is refused", async () => {
    const { handlers, opened } = setup({ frontTab: front, pickerBlocked: true });
    await handlers.onOmniboxEntered("screenshot", false, known);
    expect(opened).toHaveLength(1);
    expect(await handlers.onExternalMessage(take(id), ORIGIN)).toMatchObject({ error: "blocked" });
  });

  it("opens Morph inside the first callback, with the settings and the tab asked for in the turn of Enter", () => {
    // Callbacks are run by hand: whatever is not asked for in Enter's own turn, or opens one callback deeper, is missing.
    for (const [input, tab] of [
      ["action:qr-page", known],
      ["action:qr-page", undefined],
      ["action:capture-visible", known],
      ["action:capture-visible", undefined],
      ["job:pdf-merge", undefined],
      ["10 km to miles", known],
      ["10 km to miles", undefined],
    ] as const) {
      const { handlers, opened, deps } = setup();
      const callbacks: (() => void)[] = [];
      deps.peekSettings = (then) =>
        callbacks.push(() => {
          then({ openIn: "panel", captureTool: "" });
        });
      deps.frontTab = (then) =>
        callbacks.push(() => {
          then(front);
        });
      deps.captureVisible = (_window, then) =>
        callbacks.push(() => {
          then(Promise.resolve(PNG));
        });
      void handlers.onOmniboxEntered(input, false, tab);
      const asked = callbacks.splice(0);
      for (const callback of asked) callback();
      expect(opened, input).toHaveLength(1);
      expect(opened[0]?.tabId, input).toBe(5);
      expect(callbacks, input).toEqual([]);
    }
  });

  it("starts the picker at once when the tab is known, else after asking for it", async () => {
    const { handlers, pickers } = setup({ frontTab: front });
    void handlers.onOmniboxEntered("screenshot", false, known);
    expect(pickers).toEqual([5]);
    await handlers.onOmniboxEntered("screenshot", false, undefined);
    expect(pickers).toEqual([5, 5]);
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
    void handlers.onOmniboxEntered("json", false, { id: 7, windowId: 1 });
    expect(slow).not.toHaveBeenCalled();
  });

  it("uses the browser's copy of the settings when a click woke the worker, without waiting for the database", async () => {
    const { handlers, opened, deps } = setup({ hint: { openIn: "tab", captureTool: "ocr" } });
    deps.loadSettings = () => new Promise(() => undefined);
    const tab = { id: 7, windowId: 1, url: "https://a.test/" };
    await handlers.onMenuClick({ menuItemId: "text-json", selectionText: "x" }, 7);
    await handlers.onOmniboxEntered("json", false, { id: 7, windowId: 1 });
    await handlers.onActionClicked(7);
    await handlers.capture("visible", tab);
    expect(opened.map((o) => o.openIn)).toEqual(["tab", "tab", "tab", "tab"]);
    expect(opened[3]?.url).toContain("&tool=ocr");
  });

  it("asks for the copy before the capture, so it is known in the capture's callback", async () => {
    const order: string[] = [];
    const { handlers, deps } = setup({ hint: { openIn: "panel", captureTool: "" } });
    const real = { ...deps };
    deps.peekSettings = (then) => {
      order.push("peek");
      real.peekSettings(then);
    };
    deps.captureVisible = (windowId, then) => {
      order.push("capture");
      real.captureVisible(windowId, (shot) => {
        order.push("captured");
        then(shot);
        order.push("callback done");
      });
    };
    deps.open = (...args) => {
      order.push("open");
      return real.open(...args);
    };
    await handlers.capture("visible", { id: 5, windowId: 2 });
    // The panel is opened inside the callback, not after it: there the click still counts.
    expect(order).toEqual(["peek", "capture", "captured", "open", "callback done"]);
  });

  it("opens an omnibox tool before it remembers it", () => {
    const { handlers, opened } = setup();
    handlers.setSettings(DEFAULT_SETTINGS);
    void handlers.onOmniboxEntered("json", false, { id: 7, windowId: 1 });
    expect(opened).toHaveLength(1);
  });

  it("the toolbar button does not load the home page over handed-over content in an open panel", async () => {
    const { handlers, opened, dropped } = setup({ handover: "A".repeat(22) });
    await handlers.onActionClicked(7);
    expect(opened).toEqual([{ url: `${ORIGIN}/`, openIn: "panel", tabId: 7, keepPage: true }]);
    expect(dropped).toEqual([]);
  });

  it("the toolbar button loads the home page when the open panel shows a hand-over that failed", async () => {
    const { handlers, dropped } = setup({ handover: "A".repeat(22) });
    expect(await handlers.onExternalMessage(take("A".repeat(22)), ORIGIN)).toMatchObject({ error: "gone" });
    await handlers.onActionClicked(7);
    expect(dropped).toEqual([[7, "A".repeat(22)]]);
  });

  it("counts an unreadable image as content: Morph asks for the file there", async () => {
    const { handlers, failed } = setup();
    await handlers.onMenuClick({ menuItemId: "image-open", srcUrl: "https://a.test/x.png" }, 3);
    expect(await handlers.onExternalMessage(take("A".repeat(22)), ORIGIN)).toMatchObject({ error: "unreadable" });
    expect(failed.size).toBe(0);
  });

  it("knows an id as waiting from the click until Morph takes it", async () => {
    const { handlers } = setup();
    const click = handlers.onMenuClick({ menuItemId: "text-json", selectionText: "x" }, 7);
    await click;
    expect(await handlers.isWaiting("A".repeat(22))).toBe(true);
    await handlers.onExternalMessage(take("A".repeat(22)), ORIGIN);
    expect(await handlers.isWaiting("A".repeat(22))).toBe(false);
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

const FINDER = createFinder(message("en"));

beforeEach(() => {
  vi.useRealTimers();
});

describe("screenshots", () => {
  const region: Region = { x: 10, y: 20, w: 100, h: 50, vw: 800, vh: 600 };
  const picked = { type: "morph.region", ...region };
  const tab = { id: 5, windowId: 2, active: true, url: "https://shop.example.com/cart?token=secret" };

  it("captures the visible area from a page menu entry and hands it to Morph once", async () => {
    const { handlers, opened } = setup({ settings: { ...DEFAULT_SETTINGS, captureTool: "ocr" } });
    await handlers.onMenuClick({ menuItemId: "page-capture-visible", pageUrl: tab.url }, 5, tab);
    expect(opened).toEqual([{ url: `${ORIGIN}/open#x=${"A".repeat(22)}&tool=ocr`, openIn: "panel", tabId: 5 }]);
    expect(opened[0]?.url).not.toContain("secret");
    expect(await handlers.onExternalMessage(take("A".repeat(22)), ORIGIN)).toEqual({
      ok: true,
      v: 1,
      kind: "image",
      mime: "image/png",
      base64: toBase64(PNG),
      name: "screenshot.png",
      tool: "ocr",
      source: { host: "shop.example.com" },
    });
    expect(await handlers.onExternalMessage(take("A".repeat(22)), ORIGIN)).toEqual({ ok: false, v: 1, error: "gone" });
  });

  it("names no tool by default, so Morph shows its picker", async () => {
    const { handlers, opened, remembered } = setup();
    await handlers.capture("visible", tab);
    expect(opened[0]?.url).toBe(`${ORIGIN}/open#x=${"A".repeat(22)}`);
    expect(remembered).toEqual([]);
  });

  it("takes the picture before it opens Morph (an opening side panel would change the layout)", async () => {
    const order: string[] = [];
    const { handlers, deps } = setup({
      captureVisible: () => {
        order.push("capture");
        return Promise.resolve(PNG);
      },
    });
    const open = deps.open.bind(deps);
    deps.open = (...args) => {
      order.push("open");
      return open(...args);
    };
    await handlers.capture("visible", tab);
    expect(order).toEqual(["capture", "open"]);
  });

  it("starts the region picker for a shortcut or the popup, and opens nothing until a region comes back", async () => {
    const { handlers, opened, pickers } = setup();
    await handlers.onCommand("capture-region", tab);
    expect(pickers).toEqual([5]);
    expect(opened).toEqual([]);
  });

  it("maps the visible-area shortcut and ignores unknown commands", async () => {
    const { handlers, opened } = setup();
    await handlers.onCommand("capture-visible", tab);
    await handlers.onCommand("toString", tab);
    await handlers.onCommand("other", tab);
    expect(opened).toHaveLength(1);
  });

  it("crops the picked region and hands over that image", async () => {
    const { handlers, opened, crops } = setup({ armed: true });
    expect(await handlers.onRegionMessage(picked, { tab, frameId: 0 })).toBe(true);
    expect(crops).toEqual([{ region, format: "png" }]);
    expect(opened).toHaveLength(1);
    expect((await handlers.onExternalMessage(take("A".repeat(22)), ORIGIN))?.ok).toBe(true);
  });

  it("refuses a malformed region, a message without a tab and one from a sub-frame", async () => {
    const { handlers, opened, crops } = setup({ armed: true });
    expect(await handlers.onRegionMessage({ ...picked, w: Number.NaN }, { tab })).toBe(false);
    expect(await handlers.onRegionMessage({ ...picked, type: "other" }, { tab })).toBe(false);
    expect(await handlers.onRegionMessage(picked, {})).toBe(false);
    expect(await handlers.onRegionMessage(picked, { tab: {}, frameId: 0 })).toBe(false);
    expect(await handlers.onRegionMessage(picked, { tab, frameId: 3 })).toBe(false);
    expect(opened).toEqual([]);
    expect(crops).toEqual([]);
  });

  it("answers 'blocked' on a page the browser will not capture (chrome://, the Web Store)", async () => {
    const { handlers, opened } = setup({
      captureVisible: () => Promise.reject(new Error("Cannot access contents of the page")),
    });
    await handlers.capture("visible", { id: 5, windowId: 2, url: "chrome://extensions" });
    expect(opened).toHaveLength(1);
    expect(await handlers.onExternalMessage(take("A".repeat(22)), ORIGIN)).toEqual({
      ok: false,
      v: 1,
      error: "blocked",
    });
  });

  it("answers 'blocked' when the picker cannot be injected", async () => {
    const { handlers } = setup({ pickerBlocked: true });
    await handlers.capture("region", { id: 5, windowId: 2, url: "https://chromewebstore.google.com/" });
    expect(await handlers.onExternalMessage(take("A".repeat(22)), ORIGIN)).toEqual({
      ok: false,
      v: 1,
      error: "blocked",
    });
  });

  it("answers 'blocked' when the crop fails", async () => {
    const { handlers } = setup({ armed: true, render: () => Promise.resolve(undefined) });
    await handlers.onRegionMessage(picked, { tab, frameId: 0 });
    expect(await handlers.onExternalMessage(take("A".repeat(22)), ORIGIN)).toMatchObject({ error: "blocked" });
  });

  it("falls back to JPEG when the PNG is over the image limit, and answers too_large if that is too big as well", async () => {
    const big = new Uint8Array(25_000_001);
    big.set(PNG);
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46]);
    const formats: string[] = [];
    let captures = 0;
    const first = setup({
      captureVisible: () => {
        captures++;
        return Promise.resolve(big);
      },
      render: (image, _region, format) => {
        formats.push(format);
        return Promise.resolve(format === "png" ? image : jpeg);
      },
    });
    await first.handlers.capture("visible", tab);
    // One capture only (the call is rate-limited and a second one could show another frame); JPEG comes from the same image.
    expect(captures).toBe(1);
    expect(formats).toEqual(["png", "jpeg"]);
    expect(await first.handlers.onExternalMessage(take("A".repeat(22)), ORIGIN)).toMatchObject({
      ok: true,
      mime: "image/jpeg",
      name: "screenshot.jpg",
    });

    const second = setup({ captureVisible: () => Promise.resolve(big), render: (image) => Promise.resolve(image) });
    await second.handlers.capture("visible", tab);
    expect(await second.handlers.onExternalMessage(take("A".repeat(22)), ORIGIN)).toMatchObject({
      error: "too_large",
    });
  });

  it("does not refuse a big PNG capture in the capture call, so the re-encode can still make it fit", async () => {
    const big = new Uint8Array(30_000_000);
    big.set(PNG);
    const { handlers, opened } = setup({ captureVisible: () => Promise.resolve(big) });
    await handlers.capture("visible", tab);
    expect(opened).toHaveLength(1);
    expect(await handlers.onExternalMessage(take("A".repeat(22)), ORIGIN)).toMatchObject({ ok: true, kind: "image" });
  });

  it("arms a picker for the tab when it starts, and accepts the region message once", async () => {
    const { handlers, armed, opened, crops } = setup();
    await handlers.capture("region", tab);
    expect([...armed.keys()]).toEqual([5]);
    expect(armed.get(5)).toBeGreaterThan(Date.now());
    expect(await handlers.onRegionMessage(picked, { tab, frameId: 0 })).toBe(true);
    expect(opened).toHaveLength(1);
    expect(crops).toHaveLength(1);
    expect(await handlers.onRegionMessage(picked, { tab, frameId: 0 })).toBe(false);
    expect(crops).toHaveLength(1);
  });

  it("drops the picture and opens nothing for a region message from a tab with no live picker", async () => {
    const { handlers, crops, opened } = setup();
    await handlers.capture("region", tab);
    expect(await handlers.onRegionMessage(picked, { tab: { ...tab, id: 9 }, frameId: 0 })).toBe(false);
    expect(crops).toEqual([]);
    expect(opened).toEqual([]);
  });

  it("hands over no picture when the picker check is slower than the capture and fails", async () => {
    const slow = () => new Promise<boolean>((resolve) => setTimeout(resolve, 20, false));
    const { handlers, crops } = setup({ takePicker: slow });
    expect(await handlers.onRegionMessage(picked, { tab, frameId: 0 })).toBe(false);
    expect(crops).toEqual([]);
    expect(await handlers.onExternalMessage(take("A".repeat(22)), ORIGIN)).toMatchObject({ error: "blocked" });
  });

  it("drops the picture when another tab is in front, before or after the capture", async () => {
    const before = setup({ armed: true, activeTabId: () => 6 });
    expect(await before.handlers.onRegionMessage(picked, { tab, frameId: 0 })).toBe(false);
    expect(before.crops).toEqual([]);
    expect(before.opened).toEqual([]);

    let front = 5;
    const after = setup({
      armed: true,
      activeTabId: () => front,
      captureVisible: () => {
        // The person switches tabs while the picture is taken: it may show the other tab.
        front = 6;
        return Promise.resolve(PNG);
      },
    });
    expect(await after.handlers.onRegionMessage(picked, { tab, frameId: 0 })).toBe(false);
    expect(after.crops).toEqual([]);
    expect(await after.handlers.onExternalMessage(take("A".repeat(22)), ORIGIN)).toMatchObject({ error: "blocked" });
  });

  it("captures once at a time per tab, however many messages come", async () => {
    let captures = 0;
    const { handlers } = setup({
      captureVisible: () => {
        captures++;
        return Promise.resolve(PNG);
      },
    });
    const sent = Array.from({ length: 5 }, () => handlers.onRegionMessage(picked, { tab, frameId: 0 }));
    expect(await Promise.all(sent)).toEqual([false, false, false, false, false]);
    expect(captures).toBe(1);
  });

  it("does not capture when the tab is no longer the active one", async () => {
    let captured = false;
    const { handlers, opened } = setup({
      armed: true,
      captureVisible: () => {
        captured = true;
        return Promise.resolve(PNG);
      },
    });
    expect(await handlers.onRegionMessage(picked, { tab: { ...tab, active: false }, frameId: 0 })).toBe(false);
    expect(captured).toBe(false);
    expect(opened).toEqual([]);
  });

  it("does nothing without a tab", async () => {
    const { handlers, opened, pickers } = setup();
    await handlers.capture("region", {});
    await handlers.capture("visible", {});
    expect(opened).toEqual([]);
    expect(pickers).toEqual([]);
  });
});
