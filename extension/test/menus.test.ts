import { describe, expect, it } from "vitest";
import { buildMenu, findEntry, MENU_ENTRIES } from "../src/menus.ts";
import { DEFAULT_SETTINGS } from "../src/settings.ts";
import { routeOf } from "../src/tools.ts";

const t = (key: string) => `[${key}]`;

describe("menu", () => {
  it("has the mockup's entries in order, and no parent (the browser groups them under one Morph item)", () => {
    const items = buildMenu(DEFAULT_SETTINGS, t);
    expect(items.map((i) => [i.contexts[0], i.title])).toEqual([
      ["image", "[menuRemoveBackground]"],
      ["image", "[menuExtractText]"],
      ["image", "[menuCompressConvert]"],
      ["image", "[menuOpenInMorph]"],
      ["selection", "[menuFormatJson]"],
      ["selection", "[menuDecodeBase64]"],
      ["selection", "[menuDecodeJwt]"],
      ["selection", "[menuUrlCodec]"],
      ["selection", "[menuHash]"],
      ["selection", "[menuCompareWith]"],
      ["selection", "[menuOpenInMorph]"],
      ["page", "[menuCaptureRegion]"],
      ["page", "[menuCaptureVisible]"],
      ["page", "[menuQrPage]"],
      ["link", "[menuQrLink]"],
    ]);
    // An item of our own above them would show twice on a linked image, or empty on a mailto: link.
    expect(items.every((i) => !("parentId" in i) && findEntry(i.id) !== undefined)).toBe(true);
  });

  it("never puts a selection in a title", () => {
    expect(buildMenu(DEFAULT_SETTINGS, t).some((i) => i.title.includes("%s"))).toBe(false);
  });

  it("leaves out switched-off entries but never 'Open in Morph…'", () => {
    const off = Object.fromEntries(MENU_ENTRIES.map((e) => [e.id, false]));
    const items = buildMenu({ ...DEFAULT_SETTINGS, entries: off }, t);
    expect(items.map((i) => i.id)).toEqual(["image-open", "text-open"]);
    expect(items.some((i) => i.contexts[0] === "page")).toBe(false);
  });

  it('escapes "&" in titles (the browser takes a single one as the mark of an access key)', () => {
    const synced = { pinned: ["hash"], recent: [] };
    const items = buildMenu(
      DEFAULT_SETTINGS,
      (key, sub) => (sub === undefined ? `${key} a & b` : `Open "${sub}"`),
      synced,
    );
    expect(items[0]?.title).toBe('Open "Hash, Base64 && JWT"');
    expect(items[1]?.title).toBe("menuRemoveBackground a && b");
  });

  it("only maps to tools that exist", () => {
    for (const entry of MENU_ENTRIES) if (entry.tool !== undefined) expect(routeOf(entry.tool), entry.id).toBeDefined();
  });

  it("has a region and a visible-area capture entry on the page, none naming a tool", () => {
    const capture = MENU_ENTRIES.filter((e) => e.kind === "page" && e.qr === undefined);
    expect(capture.map((e) => e.capture)).toEqual(["region", "visible"]);
    expect(capture.every((e) => e.tool === undefined)).toBe(true);
  });

  it("finds an entry by id", () => {
    expect(findEntry("text-compare")?.tool).toBe("diff");
    expect(findEntry("nope")).toBeUndefined();
  });
});
