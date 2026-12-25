// The right-click menu: a fixed list per kind. Chrome has no "menu is about to open" event, so the list cannot adapt to
// the selection; Morph checks the fit after the click.
// The items have no parent of our own: the browser puts them under one "Morph" item (the extension's name) when two or
// more fit the click, shows a single one directly, and shows nothing when none fits. A parent we create ourselves is
// shown even when it is empty (on a mailto: link), and a second one for links doubled "Morph" on a linked image.
import type { CaptureMode } from "./capture.ts";
import type { Settings, SyncedTools } from "./settings.ts";
import { QR_TOOL, WEB_PATTERNS } from "./qr.ts";
import { findTool } from "./tools.ts";

export type MenuKind = "image" | "text" | "page" | "link";

export interface MenuEntry {
  /** The context-menu item id, and the key in Settings.entries. */
  id: string;
  kind: MenuKind;
  /** The tool name sent to Morph (`tool` in docs/design/extension/protocol.md, mapped by web core/extension/tool-map.ts); none opens the picker. */
  tool?: string;
  /** The _locales message key of the title. */
  title: string;
  /** A page entry that takes a screenshot (kind "page"). */
  capture?: CaptureMode;
  /** A QR entry: the address of the page, or of the link that was clicked (qr.ts), opened in Morph's QR tool. */
  qr?: "page" | "link";
  /** Always shown ("Open in Morph…" is the way in that cannot be switched off). */
  always?: boolean;
}

export const MENU_ENTRIES: readonly MenuEntry[] = [
  { id: "image-bgremove", kind: "image", tool: "bgremove", title: "menuRemoveBackground" },
  { id: "image-ocr", kind: "image", tool: "ocr", title: "menuExtractText" },
  { id: "image-convert", kind: "image", tool: "photo", title: "menuCompressConvert" },
  { id: "image-open", kind: "image", title: "menuOpenInMorph", always: true },
  { id: "text-json", kind: "text", tool: "json", title: "menuFormatJson" },
  { id: "text-base64", kind: "text", tool: "base64", title: "menuDecodeBase64" },
  { id: "text-jwt", kind: "text", tool: "jwt", title: "menuDecodeJwt" },
  { id: "text-url", kind: "text", tool: "url", title: "menuUrlCodec" },
  { id: "text-hash", kind: "text", tool: "hash", title: "menuHash" },
  { id: "text-compare", kind: "text", tool: "diff", title: "menuCompareWith" },
  { id: "text-open", kind: "text", title: "menuOpenInMorph", always: true },
  { id: "page-capture-region", kind: "page", capture: "region", title: "menuCaptureRegion" },
  { id: "page-capture-visible", kind: "page", capture: "visible", title: "menuCaptureVisible" },
  { id: "page-qr", kind: "page", tool: QR_TOOL, qr: "page", title: "menuQrPage" },
  { id: "link-qr", kind: "link", tool: QR_TOOL, qr: "link", title: "menuQrLink" },
];

const CONTEXT = { image: "image", text: "selection", page: "page", link: "link" } as const;

/** Most "Open “<tool>”" entries from Morph's pinned and recent tools (pinned first). */
export const MAX_SYNCED_ENTRIES = 5;
/** Tools that take a selected text (names Morph's tool-map accepts for text; a test keeps this in step). */
export const TEXT_TOOLS: readonly string[] = [
  "json",
  "yaml",
  "data",
  "query",
  "format",
  "types",
  "encode",
  "hash",
  "qr",
  "text",
];
/** Tools that take a picture. */
export const IMAGE_TOOLS: readonly string[] = ["image", "photo", "bgremove"];

/** A synced entry: the id is `tool:<tool id>:<kind>`, so the click needs no stored state. */
const SYNCED_ID = /^tool:([a-z0-9-]{1,32}):(text|image|page)$/;

export function syncedEntryId(tool: string, kind: MenuKind): string {
  return `tool:${tool}:${kind}`;
}

export function findEntry(id: string | number): MenuEntry | undefined {
  if (typeof id === "string") {
    const match = SYNCED_ID.exec(id);
    // Only a tool in the tool list and a kind it can take; anything else is not ours.
    if (match !== null) return syncedEntry(match[1] ?? "", match[2] as MenuKind);
  }
  return MENU_ENTRIES.find((entry) => entry.id === id);
}

/** The kinds a tool is offered for. A tool that takes neither a text nor a picture is offered on the page, to open it. */
export function syncedKinds(tool: string): MenuKind[] {
  const kinds: MenuKind[] = [];
  if (TEXT_TOOLS.includes(tool)) kinds.push("text");
  if (IMAGE_TOOLS.includes(tool)) kinds.push("image");
  return kinds.length > 0 ? kinds : ["page"];
}

function syncedEntry(tool: string, kind: MenuKind): MenuEntry | undefined {
  if (findTool(tool) === undefined || !syncedKinds(tool).includes(kind)) return undefined;
  return { id: syncedEntryId(tool, kind), kind, tool, title: "menuOpenTool" };
}

/** The tools to show first: pinned, then recent, each once, only known tools, at most MAX_SYNCED_ENTRIES. */
export function syncedTools(synced: SyncedTools): string[] {
  const out: string[] = [];
  for (const id of [...synced.pinned, ...synced.recent])
    if (!out.includes(id) && findTool(id) !== undefined) out.push(id);
  return out.slice(0, MAX_SYNCED_ENTRIES);
}

type MenuContext = "image" | "selection" | "page" | "link";

export interface MenuItem {
  id: string;
  title: string;
  contexts: [MenuContext, ...MenuContext[]];
  /** Only on pages with these addresses (the QR entry of a page is not offered on chrome:// or file:// pages). */
  documentUrlPatterns?: string[];
  /** Only for links to these addresses. */
  targetUrlPatterns?: string[];
}

export function isEntryShown(entry: MenuEntry, settings: Settings): boolean {
  return entry.always === true || settings.entries[entry.id] !== false;
}

/** In a menu title "&" marks the next letter as the access key and is not shown; "&&" is a plain "&". */
const escapeTitle = (title: string): string => title.replaceAll("&", "&&");

/**
 * The items to create: first the synced tools (when the setting is on), then the fixed list. `t` looks a title up
 * (chrome.i18n.getMessage, with one substitution). An id is created at most once.
 */
export function buildMenu(
  settings: Settings,
  t: (key: string, substitution?: string) => string,
  synced?: SyncedTools,
): MenuItem[] {
  const items: MenuItem[] = [];
  if (settings.syncTools && synced !== undefined) {
    for (const id of syncedTools(synced)) {
      const name = findTool(id)?.name ?? id;
      for (const kind of syncedKinds(id))
        items.push({
          id: syncedEntryId(id, kind),
          title: escapeTitle(t("menuOpenTool", name)),
          contexts: [CONTEXT[kind]],
        });
    }
  }
  for (const entry of MENU_ENTRIES) {
    if (!isEntryShown(entry, settings)) continue;
    const item: MenuItem = { id: entry.id, title: escapeTitle(t(entry.title)), contexts: [CONTEXT[entry.kind]] };
    if (entry.qr === "page") item.documentUrlPatterns = [...WEB_PATTERNS];
    // Also keeps mailto:, tel: and javascript: links free of any Morph item.
    if (entry.qr === "link") item.targetUrlPatterns = [...WEB_PATTERNS];
    items.push(item);
  }
  return items;
}
