// Where and how Morph opens. The URL carries only a random one-time id and a tool name, never content.
import { routeOf } from "./tools.ts";
import type { OpenIn } from "./settings.ts";

/** `<origin>/open#x=<id>&tool=<tool>`; without a payload, the tool's own page (or the home page). */
export function openUrl(origin: string, id?: string, toolId?: string): string {
  const route = routeOf(toolId);
  if (id === undefined) return `${origin}${route ?? "/"}`;
  return `${origin}/open#x=${id}${route === undefined || toolId === undefined ? "" : `&tool=${toolId}`}`;
}

/**
 * The same address for the side panel, with an empty query (`/open?#x=...`). A panel that is already open and still on
 * `/open` (Morph removes the fragment, and its picker stays there) would treat a new fragment as a jump inside the page:
 * nothing loads and the new content never shows. The bare "?" makes it another address, so the panel loads it. It adds
 * no information, and Morph drops it together with the fragment.
 */
export function panelUrl(url: string): string {
  return url.replace("/open#x=", "/open?#x=");
}

/** The one-time id in a panel address, or undefined for any other address. */
export function handoverId(path: string | undefined): string | undefined {
  return path === undefined ? undefined : /\/open\?#x=([^&]+)/.exec(path)?.[1];
}

type PanelApi = Pick<typeof chrome.sidePanel, "setOptions" | "getOptions" | "open"> &
  Partial<Pick<typeof chrome.sidePanel, "onClosed">>;

export interface OpenApi {
  /** Missing in a browser without a side panel: everything opens in a tab. */
  sidePanel?: PanelApi | undefined;
  tabs: Pick<typeof chrome.tabs, "create">;
}

export type Opened = "panel" | "tab";

/** How often this worker has pointed a tab's panel somewhere: tells resetHandover that something newer came in between. */
const moves = new Map<number, number>();

function point(panel: PanelApi, tabId: number, path: string): Promise<void> {
  moves.set(tabId, (moves.get(tabId) ?? 0) + 1);
  return panel.setOptions({ tabId, path, enabled: true });
}

/**
 * Side panel (the default): setOptions with the absolute address, then open. Both calls are made in the same turn,
 * inside the user's click (open must not wait for anything, not even setOptions' answer; the browser handles the two in
 * the order sent). If either is refused (no gesture, no panel support), a tab. `keepPage` opens the panel without
 * setting an address: an open panel stays on what it shows.
 * "Installed app" is best effort and is a tab: an extension cannot launch an installed web app.
 */
export async function openMorph(
  api: OpenApi,
  url: string,
  openIn: OpenIn,
  tabId: number | undefined,
  keepPage = false,
): Promise<Opened> {
  const panel = api.sidePanel;
  if (openIn === "panel" && tabId !== undefined && panel !== undefined) {
    try {
      const options = keepPage ? undefined : point(panel, tabId, panelUrl(url));
      const opened = panel.open({ tabId });
      await Promise.all([options, opened]);
      return "panel";
    } catch {
      // Fall through to a tab. The id goes to that tab, so it must not stay as the panel's address.
      if (!keepPage) await resetPanel(api, new URL(url).origin, tabId);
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
  failed?: (id: string) => Promise<boolean>,
): Promise<Opened> {
  const panel = api.sidePanel;
  if (openIn === "panel" && tabId !== undefined && panel !== undefined) {
    let opened: Promise<void>;
    try {
      opened = panel.open({ tabId });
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
        // Nothing to show but the home page: a panel that is open on handed-over content keeps it.
        const home = path === `${new URL(path).origin}/`;
        if (!home || !(await showsHandover(api, tabId, failed))) await point(panel, tabId, panelUrl(path));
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
 * True while the tab's panel is open on content that was handed over. When the panel closes, its address goes back to
 * the home page (resetHandover), so an address with an id means it is still open. Chrome before 142 does not report
 * closing: there the answer is always false and the home page is loaded as before. `failed` tells whether Morph got
 * nothing for that id: such a panel has nothing to keep.
 */
export async function showsHandover(
  api: Pick<OpenApi, "sidePanel">,
  tabId: number,
  failed?: (id: string) => Promise<boolean>,
): Promise<boolean> {
  if (api.sidePanel?.onClosed === undefined) return false;
  try {
    const id = handoverId((await api.sidePanel.getOptions({ tabId })).path);
    return id !== undefined && (await failed?.(id).catch(() => false)) !== true;
  } catch {
    return false;
  }
}

/**
 * Puts the tab's panel back on Morph's home. The per-tab address carried a one-time id; once it is used or expired it
 * must not stay, or the next time the panel opens it would show "no longer available" instead of Morph.
 * Setting another address RELOADS an open panel, and what the person has there is lost. So this runs only when the panel
 * has closed, was never opened or has nothing to keep, never because Morph took the payload.
 */
export async function resetPanel(api: Pick<OpenApi, "sidePanel">, origin: string, tabId: number): Promise<void> {
  try {
    if (api.sidePanel !== undefined) await point(api.sidePanel, tabId, `${origin}/`);
  } catch {
    // the tab is gone, or the panel is not supported: nothing to reset
  }
}

/**
 * Resets the panel if its address still carries a one-time id, and only that one when `id` is given. A newer hand-over
 * is left alone:
 * - `waiting` tells that Morph has not taken the id yet. A panel that closes just as the next hand-over opens it again
 *   can report the closing late; the address is then already the new one. (Closed for good before Morph took it, the
 *   address is reset when the payload expires.)
 * - a hand-over that arrives while this function is asking wins: its address was set after the check started.
 */
export async function resetHandover(
  api: Pick<OpenApi, "sidePanel">,
  origin: string,
  tabId: number,
  only: { id?: string; waiting?: (id: string) => Promise<boolean> } = {},
): Promise<void> {
  if (api.sidePanel === undefined) return;
  const before = moves.get(tabId);
  try {
    const id = handoverId((await api.sidePanel.getOptions({ tabId })).path);
    if (id === undefined || (only.id !== undefined && only.id !== id)) return;
    if ((await only.waiting?.(id)) === true) return;
    // The popup points the panel too, and `moves` counts this page's own calls only: look once more, right before.
    if (handoverId((await api.sidePanel.getOptions({ tabId })).path) !== id) return;
  } catch {
    return; // the tab is gone, or the id cannot be checked: better an old address than lost content
  }
  if (moves.get(tabId) === before) await resetPanel(api, origin, tabId);
}
