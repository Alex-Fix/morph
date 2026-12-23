import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MENU_ENTRIES } from "../src/menus.ts";
import { PROTOCOL_ALIASES, TOOLS } from "../src/tools.ts";

const web = (path: string) => readFileSync(new URL(`../../web/src/app/${path}`, import.meta.url), "utf8");
const registry = web("core/tools/tool-registry.ts");
const routes = web("app.routes.ts");

/** `{ id: 'json', name: 'JSON formatter', ... }` lines of tool-registry.ts. */
const registered = [...registry.matchAll(/\{ id: '([^']+)', name: '((?:[^'\\]|\\.)*)'/g)].map((m) => ({
  id: m[1] ?? "",
  name: (m[2] ?? "").replaceAll("\\'", "'"),
}));

describe("tools.json against the Morph registry", () => {
  it("reads the registry", () => {
    expect(registered.length).toBeGreaterThan(30);
  });

  it("only lists tool ids that exist in tool-registry.ts, with the same names", () => {
    for (const tool of TOOLS) {
      const found = registered.find((r) => r.id === tool.id);
      expect(found, `${tool.id} is not in tool-registry.ts`).toBeDefined();
      expect(tool.name, tool.id).toBe(found?.name);
    }
  });

  it("lists every tool of the registry in the same order, so the lists cannot drift", () => {
    expect(TOOLS.map((tool) => tool.id)).toEqual(registered.map((r) => r.id));
  });

  it("has a route in app.routes.ts for every tool, and the route is /<id>", () => {
    for (const tool of TOOLS) {
      expect(tool.route).toBe(`/${tool.id}`);
      expect(routes, tool.id).toContain(`path: '${tool.id}'`);
    }
  });

  it("has unique ids and clean aliases", () => {
    expect(new Set(TOOLS.map((tool) => tool.id)).size).toBe(TOOLS.length);
    for (const tool of TOOLS) for (const alias of tool.aliases) expect(alias).toMatch(/^[a-z0-9]+$/);
  });

  it("only maps menu entries to registered tools or protocol aliases", () => {
    for (const entry of MENU_ENTRIES) {
      if (entry.tool !== undefined)
        expect([...registered.map((r) => r.id), ...Object.keys(PROTOCOL_ALIASES)], entry.id).toContain(entry.tool);
    }
  });
});
