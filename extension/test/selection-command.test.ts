import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { createFinder } from "../src/finder.ts";
import { createHandlers, type Deps } from "../src/handlers.ts";
import { createPutbackStore } from "../src/putback-store.ts";
import { createPayloadStore } from "../src/store.ts";
import { DEFAULT_SETTINGS, type Kind, type OpenIn } from "../src/settings.ts";
import { PNG, toBase64, message } from "./helpers.ts";

const FINDER = createFinder(message("en"));

const ORIGIN = "https://morph.alexfix.dev";
const ID = "A".repeat(22);
type Selection = Awaited<ReturnType<Deps["readSelection"]>>;

function setup(
  over: {
    selection?: Selection | "throws";
    last?: Partial<Record<Kind, string>>;
    openIn?: OpenIn;
    fetchImage?: () => Promise<Uint8Array | undefined>;
    openLaterFails?: boolean;
  } = {},
) {
  const order: string[] = [];
  const opened: { url: string; openIn: string; tabId: number | undefined }[] = [];
  const remembered: [Kind, string][] = [];
  const deps: Deps = {
    localMorph: undefined,
    morphOrigin: ORIGIN,
    finder: () => FINDER,
    frontTab: (then) => {
      then(undefined);
    },
    store: createPayloadStore(new IDBFactory()),
    putbacks: createPutbackStore(new IDBFactory()),
    loadSettings: () => Promise.resolve({ ...DEFAULT_SETTINGS, openIn: over.openIn ?? "panel" }),
    readers: () => ({
      fetchImage: () => (over.fetchImage ?? (() => Promise.resolve(undefined)))(),
      hasHostPermission: () => Promise.resolve(true),
      readInPage: () => Promise.resolve(undefined),
    }),
    open: (url, openIn, tabId) => {
      order.push("open");
      opened.push({ url, openIn, tabId });
      return Promise.resolve(openIn === "panel" ? "panel" : "tab");
    },
    openLater: async (address, openIn, tabId) => {
      order.push("openLater");
      if (over.openLaterFails === true) throw new Error("tabs.create failed");
      opened.push({ url: await address, openIn, tabId });
      return openIn === "panel" ? "panel" : "tab";
    },
    readSelection: () => {
      order.push("readSelection");
      return over.selection === "throws" ? Promise.reject(new Error("blocked page")) : Promise.resolve(over.selection);
    },
    lastTool: (kind) => Promise.resolve(over.last?.[kind]),
    rememberKind: (kind, tool) => {
      remembered.push([kind, tool]);
      return Promise.resolve();
    },
    captureVisible: (_windowId, then) => {
      then(Promise.reject(new Error("unused")));
    },
    render: () => Promise.resolve(undefined),
    activeTabId: () => Promise.resolve(7),
    armPicker: () => Promise.resolve(),
    takePicker: () => Promise.resolve(false),
    startPicker: (_tabId, then) => {
      then(true);
    },
    peekSettings: (then) => {
      then(undefined);
    },
    panelHandover: (_tabId, then) => {
      then(undefined);
    },
    noteFailed: () => Promise.resolve(),
    handoverFailed: () => Promise.resolve(false),
    dropHandover: () => Promise.resolve(),
    sweepExpired: () => Promise.resolve(),
    markTarget: () => Promise.resolve(false),
    pageTab: () => Promise.resolve(undefined),
    applyPutback: () => Promise.resolve("gone"),
    focusTab: () => Promise.resolve(),
    remember: () => Promise.resolve(),
    loadSynced: () => Promise.resolve({ pinned: [], recent: [] }),
    saveSynced: () => Promise.resolve(),
    clearSynced: () => Promise.resolve(),
    rebuildMenus: () => Promise.resolve(),
    newId: () => ID,
  };
  return { deps, handlers: createHandlers(deps), order, opened, remembered };
}

const tab = { id: 7, windowId: 1, url: "https://docs.example.com/page?secret=1" };
const take = { v: 1, type: "morph.take", id: ID };
const text = (value: string): Selection => ({ text: value, focused: true, frameId: 0 });

describe("open on the selection shortcut", () => {
  it("reads the selection first, opens the panel before waiting, and hands the text over once", async () => {
    const { handlers, order, opened } = setup({ selection: text('{"a":1}'), last: { text: "json" } });
    await handlers.onCommand("open-selection", tab);
    expect(order).toEqual(["readSelection", "openLater"]);
    expect(opened).toEqual([{ url: `${ORIGIN}/open#x=${ID}`, openIn: "panel", tabId: 7 }]);
    expect(opened[0]?.url).not.toContain("secret");
    expect(await handlers.onExternalMessage(take, ORIGIN)).toEqual({
      ok: true,
      v: 1,
      kind: "text",
      text: '{"a":1}',
      tool: "json",
      source: { host: "docs.example.com" },
    });
    expect(await handlers.onExternalMessage(take, ORIGIN)).toEqual({ ok: false, v: 1, error: "gone" });
  });

  it("sends no tool when none was used before (Morph shows its picker)", async () => {
    const { handlers } = setup({ selection: text("hello") });
    await handlers.onCommand("open-selection", tab);
    const response = await handlers.onExternalMessage(take, ORIGIN);
    expect(response).toMatchObject({ ok: true, kind: "text", text: "hello" });
    expect(response).not.toHaveProperty("tool");
  });

  it("uses the tool last used for text, not the one for images or for no selection", async () => {
    const { handlers } = setup({
      selection: text("x"),
      last: { image: "ocr", none: "hash", text: "base64" },
    });
    await handlers.onCommand("open-selection", tab);
    expect(await handlers.onExternalMessage(take, ORIGIN)).toMatchObject({ tool: "base64" });
  });

  it("reads a selected image and uses the tool last used for images", async () => {
    const { handlers } = setup({
      selection: { text: "", imageSrc: "https://img.example.com/cat.png", focused: true, frameId: 2 },
      last: { image: "ocr", text: "json" },
      fetchImage: () => Promise.resolve(PNG),
    });
    await handlers.onCommand("open-selection", tab);
    expect(await handlers.onExternalMessage(take, ORIGIN)).toMatchObject({
      ok: true,
      kind: "image",
      mime: "image/png",
      base64: toBase64(PNG),
      name: "cat.png",
      tool: "ocr",
    });
  });

  it("with no selection opens the tool last used without content, with no stored payload", async () => {
    const { handlers, opened } = setup({ selection: undefined, last: { none: "hash" } });
    await handlers.onCommand("open-selection", tab);
    expect(opened).toEqual([{ url: `${ORIGIN}/hash`, openIn: "panel", tabId: 7 }]);
    expect(await handlers.onExternalMessage(take, ORIGIN)).toEqual({ ok: false, v: 1, error: "gone" });
  });

  it("with no selection and nothing remembered opens the home page", async () => {
    const { handlers, opened } = setup({ selection: undefined });
    await handlers.onCommand("open-selection", tab);
    expect(opened[0]?.url).toBe(`${ORIGIN}/`);
  });

  it("opens the home page on a page the browser blocks", async () => {
    const { handlers, opened } = setup({ selection: "throws", last: { none: "json" } });
    await handlers.onCommand("open-selection", tab);
    expect(opened[0]?.url).toBe(`${ORIGIN}/json`);
  });

  it("turns an over-large selection into the too_large state", async () => {
    const { handlers } = setup({ selection: text("x".repeat(5 * 1024 * 1024 + 1)) });
    await handlers.onCommand("open-selection", tab);
    expect(await handlers.onExternalMessage(take, ORIGIN)).toMatchObject({ ok: false, error: "too_large" });
  });

  it("opens a tab when the setting says so, and the panel is not touched", async () => {
    const { handlers, opened } = setup({ selection: text("x"), openIn: "tab" });
    await handlers.onCommand("open-selection", tab);
    expect(opened[0]).toMatchObject({ openIn: "tab" });
  });

  it("keeps nothing when nothing could be opened", async () => {
    const { handlers } = setup({ selection: text("secret"), openLaterFails: true });
    await expect(handlers.onCommand("open-selection", tab)).rejects.toThrow();
    expect(await handlers.onExternalMessage(take, ORIGIN)).toEqual({ ok: false, v: 1, error: "gone" });
  });

  it("does nothing without a tab id", async () => {
    const { handlers, order } = setup({ selection: text("x") });
    await handlers.onCommand("open-selection", {});
    expect(order).toEqual([]);
  });

  it("stores no content in what it remembers", async () => {
    const { handlers, remembered } = setup({ selection: text("secret") });
    await handlers.onCommand("open-selection", tab);
    expect(remembered).toEqual([]);
  });
});

describe("open home shortcut", () => {
  it("opens the home page in the panel", async () => {
    const { handlers, opened, order } = setup();
    await handlers.onCommand("open-home", tab);
    expect(order).toEqual(["open"]);
    expect(opened).toEqual([{ url: `${ORIGIN}/`, openIn: "panel", tabId: 7 }]);
  });
});

describe("remembering the tool per kind", () => {
  it("records a menu click on text and on an image under their kind", async () => {
    const { handlers, remembered } = setup({ fetchImage: () => Promise.resolve(PNG) });
    await handlers.onMenuClick({ menuItemId: "text-json", selectionText: "{}" }, 7);
    await handlers.onMenuClick({ menuItemId: "image-ocr", srcUrl: "https://i.example.com/a.png" }, 7);
    expect(remembered).toEqual([
      ["text", "json"],
      ["image", "ocr"],
    ]);
  });

  it("records an omnibox tool without text as 'none', with text as 'text'", async () => {
    const { handlers, remembered } = setup();
    await handlers.onOmniboxEntered("json", false, { id: 7, windowId: 1 });
    await handlers.onOmniboxEntered("hash abc", false, { id: 7, windowId: 1 });
    expect(remembered).toEqual([
      ["none", "json"],
      ["text", "hash"],
    ]);
  });
});
