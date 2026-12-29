import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { createFinder } from "../src/finder.ts";
import { message } from "./helpers.ts";
import { createHandlers, type Deps } from "../src/handlers.ts";
import { LOCAL_ORIGIN } from "../src/origins.ts";
import { DEFAULT_SETTINGS } from "../src/settings.ts";
import { createPutbackStore } from "../src/putback-store.ts";
import { createPayloadStore } from "../src/store.ts";
import type { ApplyOutcome } from "../src/putback-page.ts";

const FINDER = createFinder(message("en"));

const ORIGIN = "https://morph.alexfix.dev";
const TAKE_ID = "T".repeat(22);
const BACK_ID = "P".repeat(22);

interface Over {
  mark?: boolean;
  markThrows?: boolean;
  outcome?: ApplyOutcome | "throw";
  active?: number | undefined;
  /** The window the page tab is in now (it was in 2 at the click). */
  window?: number;
  focused?: boolean;
  tabGone?: boolean;
}

function setup(over: Over = {}) {
  const ids = [TAKE_ID, BACK_ID];
  const marks: { tabId: number; frameId: number; id: string; selectionText: string }[] = [];
  const applies: { tabId: number; frameId: number; id: string; text: string }[] = [];
  const focused: { tabId: number; windowId: number }[] = [];
  const deps: Deps = {
    localMorph: undefined,
    morphOrigin: ORIGIN,
    finder: () => FINDER,
    frontTab: (then) => {
      then(undefined);
    },
    store: createPayloadStore(new IDBFactory()),
    putbacks: createPutbackStore(new IDBFactory()),
    loadSettings: () => Promise.resolve(DEFAULT_SETTINGS),
    readers: () => ({
      fetchImage: () => Promise.resolve(undefined),
      hasHostPermission: () => Promise.resolve(false),
      readInPage: () => Promise.resolve(undefined),
    }),
    open: (_url, openIn) => Promise.resolve(openIn === "panel" ? "panel" : "tab"),
    captureVisible: (_windowId, then) => {
      then(Promise.reject(new Error("unused")));
    },
    render: () => Promise.resolve(undefined),
    activeTabId: () => Promise.resolve("active" in over ? over.active : 7),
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
    pageTab: (tabId) =>
      Promise.resolve(
        over.tabGone === true
          ? undefined
          : {
              windowId: over.window ?? 2,
              active: ("active" in over ? over.active : 7) === tabId,
              windowFocused: over.focused ?? true,
            },
      ),
    markTarget: (tabId, frameId, id, selectionText) => {
      marks.push({ tabId, frameId, id, selectionText });
      return over.markThrows === true ? Promise.reject(new Error("blocked")) : Promise.resolve(over.mark ?? true);
    },
    applyPutback: (tabId, frameId, id, text) => {
      applies.push({ tabId, frameId, id, text });
      return over.outcome === "throw" ? Promise.reject(new Error("no tab")) : Promise.resolve(over.outcome ?? "ok");
    },
    focusTab: (tabId, windowId) => {
      focused.push({ tabId, windowId });
      return Promise.resolve();
    },
    openLater: () => Promise.resolve("tab"),
    readSelection: () => Promise.resolve(undefined),
    lastTool: () => Promise.resolve(undefined),
    rememberKind: () => Promise.resolve(),
    remember: () => Promise.resolve(),
    loadSynced: () => Promise.resolve({ pinned: [], recent: [] }),
    saveSynced: () => Promise.resolve(),
    clearSynced: () => Promise.resolve(),
    rebuildMenus: () => Promise.resolve(),
    newId: () => ids.shift() ?? "Z".repeat(22),
  };
  return { deps, handlers: createHandlers(deps), marks, applies, focused };
}

const take = { v: 1, type: "morph.take", id: TAKE_ID };
const back = (text = "RESULT", id = BACK_ID) => ({ v: 1, type: "morph.putback", id, text });
const click = { menuItemId: "text-json", selectionText: "{}", editable: true, frameId: 3 };

describe("marking the field at the click", () => {
  it("sends a one-time put-back id with the text when the selection is in an editable field", async () => {
    const { handlers, marks } = setup();
    await handlers.onMenuClick(click, 7, { id: 7, windowId: 2 });
    expect(marks).toEqual([{ tabId: 7, frameId: 3, id: BACK_ID, selectionText: "{}" }]);
    expect(await handlers.onExternalMessage(take, ORIGIN)).toMatchObject({
      ok: true,
      kind: "text",
      text: "{}",
      putback: { id: BACK_ID },
    });
  });

  it("does nothing for a selection that is not in an editable field", async () => {
    const { handlers, marks } = setup();
    await handlers.onMenuClick({ ...click, editable: false }, 7, { id: 7, windowId: 2 });
    await handlers.onMenuClick({ menuItemId: "text-json", selectionText: "{}" }, 7, { id: 7, windowId: 2 });
    expect(marks).toEqual([]);
  });

  it("leaves the id out when the page says the focused element is not a usable field", async () => {
    const { handlers } = setup({ mark: false });
    await handlers.onMenuClick(click, 7, { id: 7, windowId: 2 });
    const answer = await handlers.onExternalMessage(take, ORIGIN);
    expect(answer).toMatchObject({ ok: true, kind: "text" });
    expect(answer).not.toHaveProperty("putback");
    expect(await handlers.onExternalMessage(back(), ORIGIN)).toEqual({ ok: false, v: 1, error: "gone" });
  });

  it("leaves the id out when the browser refuses the injection", async () => {
    const { handlers } = setup({ markThrows: true });
    await handlers.onMenuClick(click, 7, { id: 7, windowId: 2 });
    expect(await handlers.onExternalMessage(take, ORIGIN)).not.toHaveProperty("putback");
    expect(await handlers.onExternalMessage(back(), ORIGIN)).toEqual({ ok: false, v: 1, error: "gone" });
  });

  it("never puts the content or the page in the address", async () => {
    const opened: string[] = [];
    const { deps } = setup();
    const handlers = createHandlers({
      ...deps,
      open: (url) => {
        opened.push(url);
        return Promise.resolve("panel");
      },
    });
    await handlers.onMenuClick({ ...click, selectionText: "topsecret" }, 7, { id: 7, windowId: 2 });
    expect(opened[0]).toBe(`${ORIGIN}/open#x=${TAKE_ID}&tool=json`);
    expect(opened[0]).not.toContain(BACK_ID);
  });
});

describe("putting the result back", () => {
  async function ready(over: Over = {}) {
    const s = setup(over);
    await s.handlers.onMenuClick(click, 7, { id: 7, windowId: 2 });
    await s.handlers.onExternalMessage(take, ORIGIN);
    return s;
  }

  it("writes the text in the marked frame of the page tab, once", async () => {
    const { handlers, applies, focused } = await ready();
    expect(await handlers.onExternalMessage(back("NEW"), ORIGIN)).toEqual({ ok: true, v: 1 });
    expect(applies).toEqual([{ tabId: 7, frameId: 3, id: BACK_ID, text: "NEW" }]);
    // The page tab was in front already (side panel): nothing to switch.
    expect(focused).toEqual([]);
    expect(await handlers.onExternalMessage(back("NEW"), ORIGIN)).toEqual({ ok: false, v: 1, error: "gone" });
    expect(applies).toHaveLength(1);
  });

  it("answers nothing at all to a sender that is not Morph", async () => {
    const { handlers, applies } = await ready();
    for (const origin of ["https://evil.test", "https://morph.alexfix.dev.evil.test", undefined, 5]) {
      expect(await handlers.onExternalMessage(back(), origin)).toBeUndefined();
    }
    expect(applies).toEqual([]);
    // and the id is still good for the real Morph
    expect(await handlers.onExternalMessage(back(), ORIGIN)).toEqual({ ok: true, v: 1 });
  });

  it("refuses a malformed message without touching the page", async () => {
    const { handlers, applies } = await ready();
    expect(await handlers.onExternalMessage({ v: 2, type: "morph.putback", id: BACK_ID, text: "x" }, ORIGIN)).toEqual({
      ok: false,
      v: 1,
      error: "unsupported",
    });
    expect(await handlers.onExternalMessage(back(""), ORIGIN)).toEqual({ ok: false, v: 1, error: "unsupported" });
    expect(await handlers.onExternalMessage({ ...back(), text: 5 }, ORIGIN)).toEqual({
      ok: false,
      v: 1,
      error: "unsupported",
    });
    expect(await handlers.onExternalMessage(back("x", "short"), ORIGIN)).toEqual({ ok: false, v: 1, error: "gone" });
    expect(await handlers.onExternalMessage(back("x".repeat(5_000_001)), ORIGIN)).toEqual({
      ok: false,
      v: 1,
      error: "too_large",
    });
    expect(applies).toEqual([]);
  });

  it("an unknown id is gone", async () => {
    const { handlers, applies } = await ready();
    expect(await handlers.onExternalMessage(back("x", "Q".repeat(22)), ORIGIN)).toEqual({
      ok: false,
      v: 1,
      error: "gone",
    });
    expect(applies).toEqual([]);
  });

  it("refuses when the page tab is not the one in front, and keeps the id for another try", async () => {
    const { handlers, applies } = await ready({ active: 99 });
    expect(await handlers.onExternalMessage(back(), ORIGIN, { id: 55, windowId: 2 })).toEqual({
      ok: false,
      v: 1,
      error: "inactive",
    });
    // Not even a Morph tab of the right window that is not the tab in front.
    expect(await handlers.onExternalMessage(back(), ORIGIN, { id: 99, windowId: 3 })).toEqual({
      ok: false,
      v: 1,
      error: "inactive",
    });
    expect(applies).toEqual([]);
  });

  it("accepts Morph in a tab of the same window that is in front, and brings the page tab back", async () => {
    const { handlers, applies, focused } = await ready({ active: 99 });
    expect(await handlers.onExternalMessage(back(), ORIGIN, { id: 99, windowId: 2 })).toEqual({ ok: true, v: 1 });
    expect(applies).toHaveLength(1);
    expect(focused).toEqual([{ tabId: 7, windowId: 2 }]);
  });

  it("an inactive refusal does not use the id up", async () => {
    const s = setup({ active: 99 });
    await s.handlers.onMenuClick(click, 7, { id: 7, windowId: 2 });
    await s.handlers.onExternalMessage(take, ORIGIN);
    expect((await s.handlers.onExternalMessage(back(), ORIGIN)) as { error: string }).toMatchObject({
      error: "inactive",
    });
    expect((await s.handlers.onExternalMessage(back(), ORIGIN, { id: 99, windowId: 2 })) as { ok: boolean }).toEqual({
      ok: true,
      v: 1,
    });
  });

  it.each(["gone", "changed"] as const)("reports %s from the page and uses the id up", async (outcome) => {
    const { handlers, applies } = await ready({ outcome });
    expect(await handlers.onExternalMessage(back(), ORIGIN)).toEqual({ ok: false, v: 1, error: outcome });
    expect(await handlers.onExternalMessage(back(), ORIGIN)).toEqual({ ok: false, v: 1, error: "gone" });
    expect(applies).toHaveLength(1);
  });

  it("says gone when the tab or frame cannot be reached any more", async () => {
    const { handlers } = await ready({ outcome: "throw" });
    expect(await handlers.onExternalMessage(back(), ORIGIN)).toEqual({ ok: false, v: 1, error: "gone" });
  });

  it("looks up the page tab's window now: Morph in a tab of another window than the one at the click is refused", async () => {
    // The page tab was dragged to window 5; Morph's tab is the front tab of window 2.
    const { handlers, applies } = await ready({ active: 99, window: 5 });
    expect(await handlers.onExternalMessage(back(), ORIGIN, { id: 99, windowId: 2 })).toEqual({
      ok: false,
      v: 1,
      error: "inactive",
    });
    expect(applies).toEqual([]);
  });

  it("follows the page tab to its new window", async () => {
    const { handlers, focused } = await ready({ active: 99, window: 5 });
    expect(await handlers.onExternalMessage(back(), ORIGIN, { id: 99, windowId: 5 })).toEqual({ ok: true, v: 1 });
    expect(focused).toEqual([{ tabId: 7, windowId: 5 }]);
  });

  it("refuses when the page tab is the front tab of a window that is not the focused one", async () => {
    const { handlers, applies } = await ready({ focused: false });
    expect(await handlers.onExternalMessage(back(), ORIGIN)).toEqual({ ok: false, v: 1, error: "inactive" });
    expect(await handlers.onExternalMessage(back(), ORIGIN, { id: 7, windowId: 2 })).toEqual({
      ok: false,
      v: 1,
      error: "inactive",
    });
    expect(applies).toEqual([]);
  });

  it("says gone when the page tab is closed", async () => {
    const { handlers } = await ready({ tabGone: true });
    expect(await handlers.onExternalMessage(back(), ORIGIN)).toEqual({ ok: false, v: 1, error: "gone" });
  });
});

describe("the development origin", () => {
  it("a local Morph may put back only in a development build", async () => {
    const s = setup();
    await s.handlers.onMenuClick(click, 7, { id: 7, windowId: 2 });
    await s.handlers.onExternalMessage(take, ORIGIN);
    expect(await s.handlers.onExternalMessage(back(), "http://localhost:4200")).toBeUndefined();
    const dev = createHandlers({ ...s.deps, localMorph: LOCAL_ORIGIN });
    expect(await dev.onExternalMessage(back(), "http://localhost:4200")).toEqual({ ok: true, v: 1 });
  });
});
