import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it, vi } from "vitest";
import { createApplier, type ApplyEnv } from "../src/apply.ts";
import { createFinder } from "../src/finder.ts";
import { message } from "./helpers.ts";
import { createHandlers, type Deps } from "../src/handlers.ts";
import {
  buildMenu,
  findEntry,
  IMAGE_TOOLS,
  MAX_SYNCED_ENTRIES,
  syncedEntryId,
  syncedKinds,
  syncedTools,
  TEXT_TOOLS,
} from "../src/menus.ts";
import { MAX_SYNC_INPUT, parseToolsRequest } from "../src/protocol.ts";
import { createPutbackStore } from "../src/putback-store.ts";
import {
  clearSynced,
  DEFAULT_SETTINGS,
  loadSynced,
  normalizeSettings,
  normalizeSynced,
  saveSynced,
  type Settings,
  type SyncedTools,
} from "../src/settings.ts";
import { createPayloadStore } from "../src/store.ts";
import { findTool, TOOLS } from "../src/tools.ts";
import { readFileSync } from "node:fs";

const FINDER = createFinder(message("en"));

const ORIGIN = "https://morph.alexfix.dev";
const t = (key: string, sub?: string) => (sub === undefined ? `[${key}]` : `[${key}:${sub}]`);
const msg = (pinned: unknown, recent: unknown = []) => ({ v: 1, type: "morph.tools", pinned, recent });

const webFile = (path: string): string => {
  const url = new URL(`../../web/src/app/${path}`, import.meta.url);
  try {
    return readFileSync(url, "utf8");
  } catch {
    throw new Error(`this test reads ${url.pathname}: run it from the monorepo checkout (extension/ next to web/)`);
  }
};

describe("tool kinds", () => {
  const toolMap = webFile("core/extension/tool-map.ts");
  const registry = webFile("core/tools/tool-registry.ts");
  const ready = new Set(
    [...registry.matchAll(/\{ id: '([^']+)'[^\n]*?ready: (true|false)/g)]
      .filter((m) => m[2] === "true")
      .map((m) => m[1] ?? ""),
  );
  const block = (name: string): string => {
    const start = toolMap.indexOf(`const ${name}`);
    expect(start, name).toBeGreaterThan(-1);
    // A list ends at "];", a table at "};".
    return toolMap.slice(start, toolMap.indexOf(name === "TEXT_TARGETS" ? "];" : "};", start));
  };
  const toolsIn = (name: string) => [...block(name).matchAll(/tool: '(\w+)'/g)].map((m) => m[1] ?? "");

  it("reads the registry and the tool map", () => {
    expect(ready.size).toBeGreaterThan(30);
    expect(toolsIn("TEXT_TARGETS")).toContain("json");
    expect(toolsIn("IMAGE_ALIASES")).toContain("bgremove");
  });

  it("TEXT_TOOLS is exactly the ready tools of Morph's text targets, and IMAGE_TOOLS the ready image names", () => {
    const text = [...new Set(toolsIn("TEXT_TARGETS"))].filter((id) => ready.has(id));
    const image = [...new Set(toolsIn("IMAGE_ALIASES"))].filter((id) => ready.has(id));
    expect([...TEXT_TOOLS].sort()).toEqual(text.sort());
    expect([...IMAGE_TOOLS].sort()).toEqual(image.sort());
    // Names Morph accepts for text through its alias table are the same tools, and three for one kind of text each.
    for (const id of toolsIn("TEXT_ALIASES")) expect([...TEXT_TOOLS, "utils", "time", "color"], id).toContain(id);
  });

  it("lists only tools that are ready in Morph, so a menu entry never opens an unfinished tool", () => {
    for (const tool of TOOLS) expect(ready.has(tool.id), tool.id).toBe(true);
    for (const id of [...TEXT_TOOLS, ...IMAGE_TOOLS]) expect(findTool(id), id).toBeDefined();
  });
  it("offers a tool that takes neither only on the page", () => {
    expect(syncedKinds("json")).toEqual(["text"]);
    expect(syncedKinds("photo")).toEqual(["image"]);
    expect(syncedKinds("pdf")).toEqual(["page"]);
  });
});

describe("synced menu", () => {
  const synced: SyncedTools = { pinned: ["pdf", "json"], recent: ["json", "photo", "nope", "hash", "qr", "yaml"] };

  it("lists pinned first, then recent, each once, at most five known tools", () => {
    expect(syncedTools(synced)).toEqual(["pdf", "json", "photo", "hash", "qr"]);
    expect(syncedTools(synced)).toHaveLength(MAX_SYNCED_ENTRIES);
  });

  it("puts them first, before the fixed list, with the tool name in the title", () => {
    const items = buildMenu(DEFAULT_SETTINGS, t, synced);
    expect(items.slice(0, 5).map((i) => [i.id, i.contexts[0], i.title])).toEqual([
      ["tool:pdf:page", "page", "[menuOpenTool:PDF tools]"],
      ["tool:json:text", "selection", "[menuOpenTool:JSON formatter]"],
      ["tool:photo:image", "image", "[menuOpenTool:Resize a photo]"],
      ["tool:hash:text", "selection", "[menuOpenTool:Hash, Base64 && JWT]"],
      ["tool:qr:text", "selection", "[menuOpenTool:Make a QR code]"],
    ]);
    expect(items[5]?.id).toBe("image-bgremove");
  });

  it("never repeats an id", () => {
    const items = buildMenu(DEFAULT_SETTINGS, t, { pinned: ["json", "json", "image"], recent: ["image", "json"] });
    const ids = items.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("is the fixed menu when the setting is off or nothing was sent", () => {
    const fixed = buildMenu(DEFAULT_SETTINGS, t).map((i) => i.id);
    expect(buildMenu({ ...DEFAULT_SETTINGS, syncTools: false }, t, synced).map((i) => i.id)).toEqual(fixed);
    expect(buildMenu(DEFAULT_SETTINGS, t, { pinned: [], recent: [] }).map((i) => i.id)).toEqual(fixed);
  });

  it("finds a synced entry by id only for a known tool and a kind it takes", () => {
    expect(findEntry("tool:json:text")).toMatchObject({ kind: "text", tool: "json" });
    expect(findEntry("tool:pdf:page")).toMatchObject({ kind: "page", tool: "pdf" });
    expect(findEntry("tool:json:image")).toBeUndefined();
    expect(findEntry("tool:nope:text")).toBeUndefined();
    expect(findEntry("tool:json:text:x")).toBeUndefined();
    expect(findEntry(syncedEntryId("photo", "image"))?.tool).toBe("photo");
  });
});

describe("the message", () => {
  it("parses ids and drops anything that is not a plain id string", () => {
    expect(parseToolsRequest(msg(["json", 4, "a b", "", null, "x".repeat(40), "hash"], ["pdf"]))).toEqual({
      v: 1,
      type: "morph.tools",
      pinned: ["json", "hash"],
      recent: ["pdf"],
    });
  });
  it("refuses a wrong shape, version or type, and a list over the cap", () => {
    expect(parseToolsRequest(null)).toBeUndefined();
    expect(parseToolsRequest([])).toBeUndefined();
    expect(parseToolsRequest({ ...msg([]), v: 2 })).toBeUndefined();
    expect(parseToolsRequest({ ...msg([]), type: "morph.take" })).toBeUndefined();
    expect(parseToolsRequest(msg("json"))).toBeUndefined();
    expect(parseToolsRequest(msg([], {}))).toBeUndefined();
    expect(parseToolsRequest(msg(Array.from({ length: MAX_SYNC_INPUT + 1 }, () => "json")))).toBeUndefined();
  });
  it("normalizes against the tool list, without duplicates, capped", () => {
    const many = ["json", "csv", "image", "pdf", "svg", "batch", "subtitles", "archive", "sheet", "sqlite", "python"];
    expect(normalizeSynced({ pinned: ["json", "json", "evil", 3], recent: "x" })).toEqual({
      pinned: ["json"],
      recent: [],
    });
    expect(normalizeSynced(null)).toEqual({ pinned: [], recent: [] });
    expect(normalizeSynced({ pinned: [...many, ...many] }).pinned).toEqual(many);
  });
});

describe("storage and settings", () => {
  it("keeps ids only, can be cleared, and defaults to on", async () => {
    expect(DEFAULT_SETTINGS.syncTools).toBe(true);
    expect(normalizeSettings({ syncTools: false }).syncTools).toBe(false);
    expect(normalizeSettings({ syncTools: "no" }).syncTools).toBe(true);
    await saveSynced({ pinned: ["json"], recent: ["hash", "evil"] });
    expect(await loadSynced()).toEqual({ pinned: ["json"], recent: ["hash"] });
    await clearSynced();
    expect(await loadSynced()).toEqual({ pinned: [], recent: [] });
  });
});

function handlers(over: { settings?: Settings; stored?: SyncedTools } = {}) {
  let settings = over.settings ?? DEFAULT_SETTINGS;
  let stored: SyncedTools = over.stored ?? { pinned: [], recent: [] };
  const rebuilds: SyncedTools[] = [];
  const opened: string[] = [];
  const deps = {
    localMorph: undefined,
    morphOrigin: ORIGIN,
    finder: () => FINDER,
    frontTab: (then: (tab: undefined) => void) => {
      then(undefined);
    },
    store: createPayloadStore(new IDBFactory()),
    putbacks: createPutbackStore(new IDBFactory()),
    loadSettings: () => Promise.resolve(settings),
    peekSettings: (then: (hint: undefined) => void) => {
      then(undefined);
    },
    clearSynced: () => {
      stored = { pinned: [], recent: [] };
      return Promise.resolve();
    },
    loadSynced: () => Promise.resolve(stored),
    saveSynced: async (next: SyncedTools) => {
      await new Promise((resolve) => setTimeout(resolve, 2));
      stored = next;
    },
    rebuildMenus: () => {
      rebuilds.push(stored);
      return Promise.resolve();
    },
    open: (url: string) => {
      opened.push(url);
      return Promise.resolve("panel");
    },
    remember: () => Promise.resolve(),
    rememberKind: () => Promise.resolve(),
    newId: () => "A".repeat(22),
    readers: () => ({
      fetchImage: () => Promise.resolve(undefined),
      hasHostPermission: () => Promise.resolve(false),
      readInPage: () => Promise.resolve(undefined),
    }),
    markTarget: () => Promise.resolve(false),
  } as unknown as Deps;
  return {
    h: createHandlers(deps),
    rebuilds,
    opened,
    setStored: (next: Settings) => {
      settings = next;
    },
    get stored() {
      return stored;
    },
  };
}

describe("onExternalMessage morph.tools", () => {
  it("stores the known ids, rebuilds once and answers ok", async () => {
    const x = handlers();
    expect(await x.h.onExternalMessage(msg(["json", "evil"], ["hash"]), ORIGIN)).toEqual({ ok: true, v: 1 });
    expect(x.stored).toEqual({ pinned: ["json"], recent: ["hash"] });
    expect(x.rebuilds).toHaveLength(1);
  });

  it("does not rebuild for an unchanged list", async () => {
    const x = handlers({ stored: { pinned: ["json"], recent: [] } });
    await x.h.onExternalMessage(msg(["json"]), ORIGIN);
    expect(x.rebuilds).toHaveLength(0);
  });

  it("answers a sender that is not Morph with nothing and stores nothing", async () => {
    const x = handlers();
    for (const origin of [
      "https://evil.example",
      "https://morph.alexfix.dev.evil.example",
      undefined,
      "http://localhost:4200",
    ])
      expect(await x.h.onExternalMessage(msg(["json"]), origin)).toBeUndefined();
    expect(x.stored).toEqual({ pinned: [], recent: [] });
    expect(x.rebuilds).toHaveLength(0);
  });

  it("answers unsupported for a bad shape", async () => {
    const x = handlers();
    expect(await x.h.onExternalMessage({ v: 1, type: "morph.tools", pinned: "json", recent: [] }, ORIGIN)).toEqual({
      ok: false,
      v: 1,
      error: "unsupported",
    });
  });

  it("keeps nothing while the setting is off", async () => {
    const x = handlers({ settings: { ...DEFAULT_SETTINGS, syncTools: false } });
    expect(await x.h.onExternalMessage(msg(["json"]), ORIGIN)).toEqual({ ok: true, v: 1 });
    expect(x.stored).toEqual({ pinned: [], recent: [] });
    expect(x.rebuilds).toHaveLength(0);
  });

  it("handles overlapping messages one at a time, the last one wins", async () => {
    const x = handlers();
    await Promise.all([
      x.h.onExternalMessage(msg(["json"]), ORIGIN),
      x.h.onExternalMessage(msg(["hash"]), ORIGIN),
      x.h.onExternalMessage(msg(["qr"]), ORIGIN),
    ]);
    expect(x.stored).toEqual({ pinned: ["qr"], recent: [] });
    expect(x.rebuilds.map((r) => r.pinned)).toEqual([["json"], ["hash"], ["qr"]]);
  });
});

describe("turning the setting off", () => {
  const OFF = { ...DEFAULT_SETTINGS, syncTools: false };

  it("writes nothing when the cache is stale (on) but the stored setting is already off", async () => {
    const x = handlers();
    await x.h.onExternalMessage(msg(["json"]), ORIGIN); // fills the cache with "on"
    x.setStored(OFF); // the page saved "off"; its message has not reached the worker yet
    expect(await x.h.onExternalMessage(msg(["hash"]), ORIGIN)).toEqual({ ok: true, v: 1 });
    expect(x.stored).toEqual({ pinned: ["json"], recent: [] });
  });

  it("clears the list when the settings change to off, after a message that was already running", async () => {
    const x = handlers();
    await x.h.onExternalMessage(msg(["json"]), ORIGIN);
    const running = x.h.onExternalMessage(msg(["hash"]), ORIGIN); // read the setting as on, is writing
    await new Promise((resolve) => setTimeout(resolve, 0)); // it has checked the setting and is mid-write
    x.setStored(OFF);
    const changed = x.h.onSettingsChanged();
    await Promise.all([running, changed]);
    expect(x.stored).toEqual({ pinned: [], recent: [] });
    // And later messages are ignored.
    await x.h.onExternalMessage(msg(["qr"]), ORIGIN);
    expect(x.stored).toEqual({ pinned: [], recent: [] });
  });

  it("keeps the list when the settings change with the setting on", async () => {
    const x = handlers();
    await x.h.onExternalMessage(msg(["json"]), ORIGIN);
    await x.h.onSettingsChanged();
    expect(x.stored).toEqual({ pinned: ["json"], recent: [] });
  });
});

describe("clicking a synced entry", () => {
  it("opens a page-kind tool with no content", async () => {
    const x = handlers();
    await x.h.onMenuClick({ menuItemId: "tool:pdf:page" }, 3);
    expect(x.opened).toHaveLength(1);
    expect(x.opened[0]).toContain("pdf");
    expect(x.opened[0]).not.toContain("x=");
  });
  it("sends the selection to the named tool", async () => {
    const x = handlers();
    await x.h.onMenuClick({ menuItemId: "tool:json:text", selectionText: "{}" }, 3);
    expect(x.opened[0]).toBe(`${ORIGIN}/open#x=${"A".repeat(22)}&tool=json`);
  });
  it("ignores an id for an unknown tool", async () => {
    const x = handlers();
    await x.h.onMenuClick({ menuItemId: "tool:nope:text", selectionText: "{}" }, 3);
    expect(x.opened).toEqual([]);
  });
});

describe("rebuild queue with synced tools", () => {
  it("creates each id once per rebuild even when rebuilds overlap", async () => {
    const log: string[] = [];
    const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 1));
    const env: ApplyEnv = {
      loadSettings: () => Promise.resolve(DEFAULT_SETTINGS),
      loadSynced: () => Promise.resolve({ pinned: ["json", "pdf"], recent: ["photo"] }),
      removeAllMenus: async () => {
        log.push("removeAll");
        await tick();
      },
      createMenu: async (item) => {
        log.push(item.id);
        await tick();
        return undefined;
      },
      applyToolbar: () => Promise.resolve(),
      title: (key, sub) => t(key, sub),
      log: vi.fn(),
    };
    const { applyAll } = createApplier(env);
    await Promise.all([applyAll(true), applyAll(true), applyAll(true)]);
    const runs = log.join(",").split("removeAll").slice(1);
    expect(runs).toHaveLength(3);
    for (const run of runs) {
      const ids = run.split(",").filter(Boolean);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.slice(0, 3)).toEqual(["tool:json:text", "tool:pdf:page", "tool:photo:image"]);
    }
  });
});
