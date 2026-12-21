// The right-click menu: one parent "Morph" with a fixed list per kind. Chrome has no "menu is about to open" event, so
// the list cannot adapt to the selection; Morph checks the fit after the click.
import type { Settings } from "./settings.ts";

export const PARENT_ID = "morph";

export type MenuKind = "image" | "text";

export interface MenuEntry {
  /** The context-menu item id, and the key in Settings.entries. */
  id: string;
  kind: MenuKind;
  /** The tool name sent to Morph (`tool` in docs/design/extension/protocol.md, mapped by web core/extension/tool-map.ts); none opens the picker. */
  tool?: string;
  /** The _locales message key of the title. */
  title: string;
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
];

export function findEntry(id: string | number): MenuEntry | undefined {
  return MENU_ENTRIES.find((entry) => entry.id === id);
}

export interface MenuItem {
  id: string;
  title: string;
  contexts: ["image" | "selection", ...("image" | "selection")[]];
  parentId?: string;
}

export function isEntryShown(entry: MenuEntry, settings: Settings): boolean {
  return entry.always === true || settings.entries[entry.id] !== false;
}

/** The items to create, parent first. `t` looks a title up (chrome.i18n.getMessage). */
export function buildMenu(settings: Settings, t: (key: string) => string): MenuItem[] {
  const items: MenuItem[] = [{ id: PARENT_ID, title: t("menuParent"), contexts: ["image", "selection"] }];
  for (const entry of MENU_ENTRIES) {
    if (!isEntryShown(entry, settings)) continue;
    items.push({
      id: entry.id,
      title: t(entry.title),
      contexts: [entry.kind === "image" ? "image" : "selection"],
      parentId: PARENT_ID,
    });
  }
  return items;
}
