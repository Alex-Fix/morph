// The tool list (tools.json, mirrored from web/src/app/core/tools/tool-registry.ts; a test keeps them in step).
import list from "./tools.json" with { type: "json" };

export interface Tool {
  id: string;
  name: string;
  route: string;
  aliases: string[];
}

export const TOOLS: readonly Tool[] = list;

export function findTool(id: string | undefined): Tool | undefined {
  return id === undefined ? undefined : TOOLS.find((tool) => tool.id === id);
}

/**
 * Names the menu and the popup send that are not registry ids (protocol.md "Tool ids"): Morph's tool-map turns them into a tool and
 * a mode. The value is the page of the tool, for opening without content.
 */
export const PROTOCOL_ALIASES: Readonly<Record<string, string>> = {
  base64: "/hash",
  jwt: "/hash",
  url: "/encode",
  diff: "/format",
  ocr: "/photo",
  units: "/utils",
  urldecode: "/encode",
  timestamp: "/time",
  cron: "/time",
  regex: "/text",
};

/** The registry id behind a tool name the extension may send ("jwt" is "hash"); an unknown name stays as it is. */
export function toolIdOf(name: string): string {
  if (findTool(name) !== undefined) return name;
  const route = routeOf(name);
  return TOOLS.find((tool) => tool.route === route)?.id ?? name;
}

/** The route of a tool name the extension may send (registry id or protocol alias). */
export function routeOf(name: string | undefined): string | undefined {
  if (name === undefined) return undefined;
  return findTool(name)?.route ?? (Object.hasOwn(PROTOCOL_ALIASES, name) ? PROTOCOL_ALIASES[name] : undefined);
}
