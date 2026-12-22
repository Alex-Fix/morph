// Where and how Morph opens. The URL carries only a random one-time id and a tool name, never content.
import { routeOf } from "./tools.ts";
import type { OpenIn } from "./settings.ts";

/** `<origin>/open#x=<id>&tool=<tool>`; without a payload, the tool's own page (or the home page). */
export function openUrl(origin: string, id?: string, toolId?: string): string {
  const route = routeOf(toolId);
  if (id === undefined) return `${origin}${route ?? "/"}`;
  return `${origin}/open#x=${id}${route === undefined || toolId === undefined ? "" : `&tool=${toolId}`}`;
}

export interface OpenApi {
  sidePanel: Pick<typeof chrome.sidePanel, "setOptions" | "open">;
  tabs: Pick<typeof chrome.tabs, "create">;
}

export type Opened = "panel" | "tab";

/**
 * Side panel (the default): setOptions with the absolute address, then open. Both calls are made in the same turn,
 * inside the user's click (open must not wait for anything slow, not even setOptions' answer; the browser handles the
 * two in the order sent). If either is refused (no gesture, no panel support), a tab.
 * "Installed app" is best effort and is a tab: an extension cannot launch an installed web app.
 */
export async function openMorph(api: OpenApi, url: string, openIn: OpenIn, tabId: number | undefined): Promise<Opened> {
  if (openIn === "panel" && tabId !== undefined) {
    try {
      const options = api.sidePanel.setOptions({ tabId, path: url, enabled: true });
      const opened = api.sidePanel.open({ tabId });
      await Promise.all([options, opened]);
      return "panel";
    } catch {
      // fall through to a tab
    }
  }
  await api.tabs.create({ url });
  return "tab";
}

/**
 * Like openMorph, for a page that is only known after something slow (reading the selection). `sidePanel.open` is called
 * first, in the same turn as the shortcut (it needs the user gesture and must not wait for anything); the address is
 * set when it is known, and the panel follows it. Without a panel (or if the browser refuses), a tab: creating a tab
 * needs no gesture, so it can wait for the address.
 */
export async function openMorphLater(
  api: OpenApi,
  address: Promise<string>,
  openIn: OpenIn,
  tabId: number | undefined,
): Promise<Opened> {
  if (openIn === "panel" && tabId !== undefined) {
    let opened: Promise<void>;
    try {
      opened = api.sidePanel.open({ tabId });
    } catch {
      opened = Promise.reject(new Error("unsupported"));
    }
    // Waiting for the address must not leave a rejected open unhandled.
    const refused = opened.then(
      () => false,
      () => true,
    );
    const path = await address;
    if (!(await refused)) {
      try {
        await api.sidePanel.setOptions({ tabId, path, enabled: true });
      } catch {
        // The panel is open on Morph's home page; a second window of Morph would only duplicate it.
      }
      return "panel";
    }
    await api.tabs.create({ url: path });
    return "tab";
  }
  await api.tabs.create({ url: await address });
  return "tab";
}

/**
 * Puts the tab's panel back on Morph's home. The per-tab path carried a one-time id; once it is taken (or expired) it
 * must not stay as the panel's address, or the next time the panel opens it would show "no longer available".
 */
export async function resetPanel(api: Pick<OpenApi, "sidePanel">, origin: string, tabId: number): Promise<void> {
  try {
    await api.sidePanel.setOptions({ tabId, path: `${origin}/`, enabled: true });
  } catch {
    // the tab is gone, or the panel is not supported: nothing to reset
  }
}
