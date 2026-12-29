import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MENU_ENTRIES } from "../src/menus.ts";
import { PROTOCOL_ALIASES } from "../src/tools.ts";

const toolMap = readFileSync(new URL("../../web/src/app/core/extension/tool-map.ts", import.meta.url), "utf8");

/** Names Morph's tool-map accepts: the keys of its two alias tables, and the tools in its text list. */
const aliases = [...toolMap.matchAll(/^const \w+_ALIASES[^{]*\{\n([\s\S]*?)^\};/gm)].map((m) => m[1]).join("");
const accepted = new Set([
  ...[...aliases.matchAll(/^ {2}(\w+): \{ tool:/gm)].map((m) => m[1]),
  ...[...toolMap.matchAll(/\{ tool: '(\w+)'/g)].map((m) => m[1]),
]);

describe("tool names sent to Morph", () => {
  it("reads the tool map", () => {
    for (const name of ["json", "hash", "base64", "jwt", "url", "diff", "image", "photo", "bgremove", "ocr"])
      expect(accepted.has(name), name).toBe(true);
  });

  it("every tool a menu entry sends is a name Morph's tool-map accepts", () => {
    for (const entry of MENU_ENTRIES)
      if (entry.tool !== undefined) expect(accepted.has(entry.tool), `${entry.id}: ${entry.tool}`).toBe(true);
  });

  it("every protocol alias the extension knows is accepted by Morph", () => {
    for (const name of Object.keys(PROTOCOL_ALIASES)) expect(accepted.has(name), name).toBe(true);
  });

  it("entries that differ only by mode send different names", () => {
    // The two QR entries share a tool: they differ in what is sent (the page or the link), not in the mode.
    const names = MENU_ENTRIES.filter((e) => e.tool !== undefined && e.qr === undefined).map((e) => e.tool);
    expect(new Set(names).size).toBe(names.length);
  });
});
