import { IDBFactory } from "fake-indexeddb";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createFinder } from "../src/finder.ts";
import { message } from "./helpers.ts";
import { createHandlers, type Deps, type MenuClick } from "../src/handlers.ts";
import { buildMenu, findEntry, MAX_SYNCED_ENTRIES, MENU_ENTRIES } from "../src/menus.ts";
import { isQrAddress, MAX_QR_ADDRESS } from "../src/qr.ts";
import { DEFAULT_SETTINGS } from "../src/settings.ts";
import { createPutbackStore } from "../src/putback-store.ts";
import { createPayloadStore } from "../src/store.ts";

const FINDER = createFinder(message("en"));

const ORIGIN = "https://morph.alexfix.dev";
const ID = "A".repeat(22);
const t = (key: string, sub?: string) => (sub === undefined ? `[${key}]` : `[${key}:${sub}]`);

function setup() {
  const opened: { url: string; openIn: string }[] = [];
  const remembered: string[] = [];
  const kinds: string[] = [];
  const deps = {
    localMorph: undefined,
    morphOrigin: ORIGIN,
    finder: () => FINDER,
    frontTab: (then: (tab: undefined) => void) => {
      then(undefined);
    },
    store: createPayloadStore(new IDBFactory()),
    putbacks: createPutbackStore(new IDBFactory()),
    loadSettings: () => Promise.resolve(DEFAULT_SETTINGS),
    open: (url: string, openIn: string) => {
      opened.push({ url, openIn });
      return Promise.resolve("panel" as const);
    },
    remember: (id: string) => {
      remembered.push(id);
      return Promise.resolve();
    },
    rememberKind: (kind: string) => {
      kinds.push(kind);
      return Promise.resolve();
    },
    noteFailed: () => Promise.resolve(),
    peekSettings: (then: (hint: undefined) => void) => {
      then(undefined);
    },
    newId: () => ID,
  } as unknown as Deps;
  return { handlers: createHandlers(deps), opened, remembered, kinds };
}

const take = { v: 1, type: "morph.take", id: ID };

describe("QR address check", () => {
  it("accepts web addresses unchanged and refuses everything else", () => {
    for (const ok of ["https://example.com/a?b=1#c", "http://localhost:3000/", "https://u:p@example.com/x"])
      expect(isQrAddress(ok), ok).toBe(true);
    for (const no of [
      "chrome://settings",
      "chrome-extension://abc/page.html",
      "file:///etc/passwd",
      "about:blank",
      "data:text/html,<p>x</p>",
      "javascript:alert(1)",
      "blob:https://example.com/1",
      "mailto:a@b.c",
      "example.com",
      "",
      undefined,
      42,
    ])
      expect(isQrAddress(no), String(no)).toBe(false);
  });

  it("caps the length and never cuts an address", () => {
    const base = "https://example.com/?q=";
    expect(isQrAddress(base + "a".repeat(MAX_QR_ADDRESS - base.length))).toBe(true);
    expect(isQrAddress(base + "a".repeat(MAX_QR_ADDRESS - base.length + 1))).toBe(false);
  });
});

describe("QR menu entries", () => {
  it("has a page entry and a link entry, each only for web addresses, no duplicate ids", () => {
    const items = buildMenu(DEFAULT_SETTINGS, t);
    const page = items.find((i) => i.id === "page-qr");
    const link = items.find((i) => i.id === "link-qr");
    expect(page).toMatchObject({ contexts: ["page"], title: "[menuQrPage]" });
    expect(page?.documentUrlPatterns).toEqual(["http://*/*", "https://*/*"]);
    expect(link).toMatchObject({ contexts: ["link"], title: "[menuQrLink]" });
    expect(link?.targetUrlPatterns).toEqual(["http://*/*", "https://*/*"]);
    // Nothing else is offered on a link, so mailto:, tel: and javascript: links get no Morph item at all.
    expect(items.filter((i) => i.contexts.includes("link"))).toEqual([link]);
    const ids = items.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("does not clash with the synced tool entries, even for the QR tool", () => {
    const synced = { pinned: ["qr", "json", "pdf"], recent: ["image", "text", "yaml", "hash"] };
    const items = buildMenu(DEFAULT_SETTINGS, t, synced);
    const ids = items.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain("tool:qr:text");
    expect(ids.filter((id) => id.startsWith("tool:")).length).toBeGreaterThan(0);
    expect(MAX_SYNCED_ENTRIES).toBe(5);
    expect(findEntry("tool:qr:page")).toBeUndefined();
    expect(findEntry("page-qr")?.qr).toBe("page");
    expect(findEntry("link-qr")?.qr).toBe("link");
  });

  it("can be switched off like the other entries", () => {
    const off = { ...DEFAULT_SETTINGS, entries: { "page-qr": false, "link-qr": false } };
    const ids = buildMenu(off, t).map((i) => i.id);
    expect(ids).not.toContain("page-qr");
    expect(ids).not.toContain("link-qr");
    // With the link entry off nothing is left on links (no dead "Morph" item).
    expect(buildMenu(off, t).some((i) => i.contexts.includes("link"))).toBe(false);
    expect(ids).toContain("page-capture-region");
    expect(MENU_ENTRIES.filter((e) => e.qr !== undefined).every((e) => e.always !== true)).toBe(true);
  });
});

describe("QR click", () => {
  it("sends the page address unchanged through the one-time handoff, never in Morph's address", async () => {
    const { handlers, opened, remembered, kinds } = setup();
    const page = "https://shop.example.com/cart?token=s3cret&a=1#frag";
    await handlers.onMenuClick({ menuItemId: "page-qr", pageUrl: page }, 4);
    expect(opened).toEqual([{ url: `${ORIGIN}/open#x=${ID}&tool=qr`, openIn: "panel" }]);
    expect(opened[0]?.url).not.toContain("s3cret");
    expect(remembered).toEqual(["qr"]);
    expect(kinds).toEqual([]);
    expect(await handlers.onExternalMessage(take, ORIGIN)).toEqual({
      ok: true,
      v: 1,
      kind: "text",
      text: page,
      tool: "qr",
      via: "page",
      source: { host: "shop.example.com" },
    });
    expect(await handlers.onExternalMessage(take, ORIGIN)).toEqual({ ok: false, v: 1, error: "gone" });
  });

  it("sends the top page's address, not the frame's, when the click was inside a frame", async () => {
    const { handlers } = setup();
    await handlers.onMenuClick(
      {
        menuItemId: "page-qr",
        pageUrl: "https://top.example/page",
        frameUrl: "https://ads.example/frame?x=1",
        frameId: 7,
      } as MenuClick,
      4,
    );
    expect(await handlers.onExternalMessage(take, ORIGIN)).toMatchObject({ text: "https://top.example/page" });
  });

  it("marks the text as a page or a link address (via) and keeps the browser's form of the address", async () => {
    const { handlers } = setup();
    await handlers.onMenuClick(
      { menuItemId: "link-qr", linkUrl: "https://Example.com", pageUrl: "https://p.example/" },
      4,
    );
    expect(await handlers.onExternalMessage(take, ORIGIN)).toMatchObject({ text: "https://example.com/", via: "link" });
    await handlers.onMenuClick({ menuItemId: "page-qr", pageUrl: "https://p.example/a" }, 4);
    expect(await handlers.onExternalMessage(take, ORIGIN)).toMatchObject({ via: "page" });
  });

  it("sends the link, not the page", async () => {
    const { handlers } = setup();
    await handlers.onMenuClick(
      { menuItemId: "link-qr", linkUrl: "https://other.example/x?y=1", pageUrl: "https://page.example/" },
      4,
    );
    const answer = await handlers.onExternalMessage(take, ORIGIN);
    expect(answer).toMatchObject({ ok: true, text: "https://other.example/x?y=1", tool: "qr" });
  });

  it.each([
    ["page-qr", { pageUrl: "chrome://settings" }],
    ["page-qr", { pageUrl: "file:///home/me/secret.txt" }],
    ["page-qr", {}],
    ["link-qr", { linkUrl: "javascript:alert(1)", pageUrl: "https://page.example/" }],
    ["link-qr", { linkUrl: "https://x.example/" + "a".repeat(MAX_QR_ADDRESS), pageUrl: "https://page.example/" }],
  ])("%s with a refused address answers 'unsupported' and carries none of it", async (menuItemId, rest) => {
    const { handlers, remembered, opened } = setup();
    await handlers.onMenuClick({ menuItemId, ...rest }, 4);
    // Nothing is counted as a recently used tool, and Morph's address names no tool.
    expect(remembered).toEqual([]);
    expect(opened[0]?.url).toBe(`${ORIGIN}/open#x=${ID}`);
    expect(await handlers.onExternalMessage(take, ORIGIN)).toMatchObject({ ok: false, v: 1, error: "unsupported" });
  });
});

describe("QR and the manifest", () => {
  it("needs no new permission", () => {
    const manifest = readFileSync(new URL("../src/manifest.ts", import.meta.url), "utf8");
    expect(manifest).not.toMatch(/"tabs"|"history"|"bookmarks"|"webNavigation"|"storage"/);
  });
});
