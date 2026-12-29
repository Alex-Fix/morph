import { describe, expect, it } from "vitest";
import { resolveTool } from "../../web/src/app/core/extension/tool-map.ts";
import { MENU_ENTRIES } from "../src/menus.ts";
import { PROTOCOL_ALIASES } from "../src/tools.ts";

/** Morph's own rule for a name: the tool it opens, or nothing (then the picker). */
const accepted = (name: string) =>
  [{ kind: "text" } as const, { kind: "image", mime: "image/png", name: "a.png" } as const].some(
    (content) => resolveTool(content, name) !== null,
  );

describe("tool names sent to Morph", () => {
  it("reads the tool map", () => {
    for (const name of ["json", "hash", "base64", "jwt", "url", "diff", "image", "photo", "bgremove", "ocr"])
      expect(accepted(name), name).toBe(true);
  });

  it("every tool a menu entry sends is a name Morph's tool-map accepts", () => {
    for (const entry of MENU_ENTRIES)
      if (entry.tool !== undefined) expect(accepted(entry.tool), `${entry.id}: ${entry.tool}`).toBe(true);
  });

  it("every protocol alias the extension knows is accepted by Morph", () => {
    for (const name of Object.keys(PROTOCOL_ALIASES)) expect(accepted(name), name).toBe(true);
  });

  it("entries that differ only by mode send different names", () => {
    // The two QR entries share a tool: they differ in what is sent (the page or the link), not in the mode.
    const names = MENU_ENTRIES.filter((e) => e.tool !== undefined && e.qr === undefined).map((e) => e.tool);
    expect(new Set(names).size).toBe(names.length);
  });
});
