import { describe, expect, it } from "vitest";
import { buildMenu, findEntry, MENU_ENTRIES, PARENT_ID } from "../src/menus.ts";
import { DEFAULT_SETTINGS } from "../src/settings.ts";
import { routeOf } from "../src/tools.ts";

const t = (key: string) => `[${key}]`;

describe("menu", () => {
  it("has one parent and the mockup's entries in order", () => {
    const items = buildMenu(DEFAULT_SETTINGS, t);
    expect(items[0]).toEqual({ id: PARENT_ID, title: "[menuParent]", contexts: ["image", "selection"] });
    expect(items.slice(1).map((i) => [i.contexts[0], i.title])).toEqual([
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
    ]);
    expect(items.slice(1).every((i) => i.parentId === PARENT_ID)).toBe(true);
  });

  it("never puts a selection in a title", () => {
    expect(buildMenu(DEFAULT_SETTINGS, t).some((i) => i.title.includes("%s"))).toBe(false);
  });

  it("leaves out switched-off entries but never 'Open in Morph…'", () => {
    const off = Object.fromEntries(MENU_ENTRIES.map((e) => [e.id, false]));
    const items = buildMenu({ ...DEFAULT_SETTINGS, entries: off }, t);
    expect(items.map((i) => i.id)).toEqual([PARENT_ID, "image-open", "text-open"]);
  });

  it("only maps to tools that exist", () => {
    for (const entry of MENU_ENTRIES) if (entry.tool !== undefined) expect(routeOf(entry.tool), entry.id).toBeDefined();
  });

  it("finds an entry by id", () => {
    expect(findEntry("text-compare")?.tool).toBe("diff");
    expect(findEntry("nope")).toBeUndefined();
  });
});
