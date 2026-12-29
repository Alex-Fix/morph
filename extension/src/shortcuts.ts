// The keyboard shortcuts as this browser has them, for the settings page and the welcome page.
import { t } from "./i18n.ts";

export interface Shortcut {
  /** What it does, in the browser's language (from the manifest). */
  description: string;
  /** The keys as the browser writes them; empty when none are assigned (a conflict, or the person removed them). */
  keys: string;
}

/** In the order of the manifest: the browser lists them by name. A command that is not here comes last. */
const ORDER = ["open-selection", "open-home", "capture-region", "capture-visible"];
const rank = (name = ""): number => (ORDER.includes(name) ? ORDER.indexOf(name) : ORDER.length);

export async function loadShortcuts(): Promise<Shortcut[]> {
  const commands = await chrome.commands.getAll().catch(() => []);
  return commands
    .filter((command) => command.name !== undefined && command.name !== "_execute_action")
    .sort((a, b) => rank(a.name) - rank(b.name))
    .map((command) => ({ description: command.description ?? command.name ?? "", keys: command.shortcut ?? "" }));
}

/** The keys, or "Not set". Same pill for both; only a real key is a <kbd>. */
export function keysElement({ keys }: Shortcut): HTMLElement {
  const el = document.createElement(keys === "" ? "span" : "kbd");
  el.className = keys === "" ? "pill unset" : "pill";
  el.textContent = keys === "" ? t("optionsKeysUnset") : keys;
  return el;
}

/** chrome:// pages cannot be linked to; an extension page may open this one. */
export function openShortcutSettings(): void {
  void chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
}
