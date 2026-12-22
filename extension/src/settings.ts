// Settings and the "recent" list, in the extension's IndexedDB (no `storage` permission, nothing synced to an account).
import { KV, openDb, transact, wrap } from "./db.ts";
import { routeOf } from "./tools.ts";

export type OpenIn = "panel" | "tab" | "app";
export type Toolbar = "panel" | "popup";
export type Theme = "system" | "light" | "dark";
/** Where a screenshot goes: "" lets Morph's picker ask, else the tool name the protocol knows (protocol.md). */
export const CAPTURE_TOOLS = ["", "ocr", "bgremove", "photo"] as const;
export type CaptureTool = (typeof CAPTURE_TOOLS)[number];

export interface Settings {
  openIn: OpenIn;
  toolbar: Toolbar;
  theme: Theme;
  /** The tool a screenshot or a region opens in (a tool name only, never content). */
  captureTool: CaptureTool;
  /** Menu entry id to shown; missing means shown. */
  entries: Record<string, boolean>;
}

export const DEFAULT_SETTINGS: Settings = {
  openIn: "panel",
  toolbar: "panel",
  theme: "system",
  captureTool: "",
  entries: {},
};
export const MAX_RECENT = 5;

const pick = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.find((item) => item === value) ?? fallback;

/** Anything read from storage is checked: unknown values fall back to the defaults. */
export function normalizeSettings(raw: unknown): Settings {
  const value = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const entries: Record<string, boolean> = {};
  if (typeof value.entries === "object" && value.entries !== null) {
    for (const [key, shown] of Object.entries(value.entries)) if (typeof shown === "boolean") entries[key] = shown;
  }
  return {
    openIn: pick(value.openIn, ["panel", "tab", "app"], DEFAULT_SETTINGS.openIn),
    toolbar: pick(value.toolbar, ["panel", "popup"], DEFAULT_SETTINGS.toolbar),
    theme: pick(value.theme, ["system", "light", "dark"], DEFAULT_SETTINGS.theme),
    captureTool: pick(value.captureTool, CAPTURE_TOOLS, DEFAULT_SETTINGS.captureTool),
    entries,
  };
}

/** Adds a tool id at the front, without duplicates, at most five. */
export function pushRecent(recent: readonly string[], id: string): string[] {
  return [id, ...recent.filter((item) => item !== id)].slice(0, MAX_RECENT);
}

async function readKey(key: string): Promise<unknown> {
  const db = await openDb();
  try {
    return await transact(db, KV, "readonly", (tx) => wrap(tx.objectStore(KV).get(key)));
  } finally {
    db.close();
  }
}

async function writeKey(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  try {
    await transact(db, KV, "readwrite", (tx) => wrap(tx.objectStore(KV).put(value, key)));
  } finally {
    db.close();
  }
}

export async function loadSettings(): Promise<Settings> {
  return normalizeSettings(await readKey("settings"));
}

export async function saveSettings(settings: Settings): Promise<void> {
  await writeKey("settings", settings);
}

export async function loadRecent(): Promise<string[]> {
  const raw = await readKey("recent");
  return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === "string").slice(0, MAX_RECENT) : [];
}

/** Records a tool id (never text or an image). */
export async function rememberTool(id: string): Promise<void> {
  await writeKey("recent", pushRecent(await loadRecent(), id));
}

/** What a selection is: text, an image, or nothing (Morph opened without content). */
export type Kind = "text" | "image" | "none";
export const KINDS: readonly Kind[] = ["text", "image", "none"];
export type LastTools = Partial<Record<Kind, string>>;

/** Anything read from storage is checked: only known tool names, only the three kinds. */
export function normalizeLastTools(raw: unknown): LastTools {
  const value = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const out: LastTools = {};
  for (const kind of KINDS) {
    const name = value[kind];
    if (typeof name === "string" && routeOf(name) !== undefined) out[kind] = name;
  }
  return out;
}

export async function loadLastTools(): Promise<LastTools> {
  return normalizeLastTools(await readKey("lastTools"));
}

/** The tool most recently used for a kind of content: a tool name only, never text or an image. */
export async function rememberKind(kind: Kind, tool: string): Promise<void> {
  if (routeOf(tool) === undefined) return;
  await writeKey("lastTools", { ...(await loadLastTools()), [kind]: tool });
}

export async function clearLastTools(): Promise<void> {
  await writeKey("lastTools", {});
}
