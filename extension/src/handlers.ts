// The service worker's behaviour, with every browser dependency passed in (see background/index.ts for the wiring).
import { readImage, type ImageReaders } from "./image-read.ts";
import { findEntry } from "./menus.ts";
import { parseInput } from "./omnibox.ts";
import { isAllowedOrigin } from "./origins.ts";
import { openUrl, type Opened } from "./open.ts";
import { buildTextPayload, errorPayload, type Context, type Stored, toResponse } from "./payload.ts";
import { PAYLOAD_TTL_MS, failure, isFailure, parseTakeRequest, type TakeResponse } from "./protocol.ts";
import type { PayloadStore } from "./store.ts";
import type { OpenIn, Settings } from "./settings.ts";
import { TOOLS } from "./tools.ts";

/** An image that takes longer than this to read is reported as unreadable instead of keeping Morph waiting. */
export const IMAGE_READ_TIMEOUT_MS = 20_000;

export interface Deps {
  /** A development build also accepts a local Morph (origins.ts LOCAL_ORIGIN); the store build passes undefined. */
  localMorph: RegExp | undefined;
  /** The exact MORPH_ORIGIN of a development build (a LAN dev site); undefined in the store build. */
  devMorph?: string | undefined;
  /** Where Morph opens. */
  morphOrigin: string;
  store: PayloadStore;
  loadSettings(): Promise<Settings>;
  readers(tabId: number | undefined, frameId: number | undefined): ImageReaders;
  open(url: string, openIn: OpenIn, tabId: number | undefined): Promise<Opened>;
  /** Puts the tab's side panel back on Morph's home once its one-time id is used up or expired. */
  resetPanel(tabId: number): Promise<void>;
  remember(toolId: string): Promise<void>;
  newId(): string;
}

export interface MenuClick {
  menuItemId: string | number;
  srcUrl?: string | undefined;
  selectionText?: string | undefined;
  pageUrl?: string | undefined;
  frameId?: number | undefined;
}

export function createHandlers(deps: Deps) {
  /** Payloads still being read: Morph's take waits for them, so the panel can open inside the click. */
  const pending = new Map<string, Promise<void>>();
  /** The tab whose side panel was pointed at a one-time id, until that id is taken or expires. */
  const panelTabs = new Map<string, number>();
  /**
   * Settings kept in memory (filled by the first load and by `setSettings` when the settings page saves), so a click
   * can open Morph in the same turn as the click, without waiting for IndexedDB first.
   */
  let settingsCache: Settings | undefined;

  function setSettings(settings: Settings): void {
    settingsCache = settings;
  }

  async function loadSettingsOnce(): Promise<Settings> {
    settingsCache ??= await deps.loadSettings();
    return settingsCache;
  }

  /** Back to Morph's home for a tab, unless a newer one-time id is still pointing that tab's panel elsewhere. */
  function releasePanel(id: string, recorded?: number): void {
    const tabId = panelTabs.get(id) ?? recorded;
    if (tabId === undefined) return;
    panelTabs.delete(id);
    if ([...panelTabs.values()].includes(tabId)) return;
    void deps.resetPanel(tabId).catch(() => undefined);
  }

  /**
   * Starts reading and opens Morph at once (the click's gesture is short), without waiting for the payload: a take
   * that arrives early waits for it.
   */
  async function handoff(
    build: () => Promise<Stored>,
    toolId: string | undefined,
    openIn: OpenIn,
    tabId: number | undefined,
  ): Promise<void> {
    const id = deps.newId();
    const panelTab = openIn === "panel" ? tabId : undefined;
    const ready = build()
      .catch((): Stored => errorPayload("unreadable", {}))
      .then((stored) => deps.store.put(id, panelTab === undefined ? stored : { ...stored, panelTabId: panelTab }))
      .then(() => {
        // A worker that is still alive after the lifetime cleans up; one that went to sleep cleans up when it wakes
        // (background/index.ts sweeps at every start).
        setTimeout(() => {
          void deps.store.sweep().catch(() => undefined);
          releasePanel(id);
        }, PAYLOAD_TTL_MS + 1000);
      })
      .catch(() => undefined);
    pending.set(id, ready);
    if (panelTab !== undefined) panelTabs.set(id, panelTab);
    try {
      const remembered = toolId === undefined ? undefined : deps.remember(toolId).catch(() => undefined);
      const opened = await deps.open(openUrl(deps.morphOrigin, id, toolId), openIn, tabId);
      if (opened !== "panel") panelTabs.delete(id);
      await Promise.all([ready, remembered]);
    } catch (error) {
      // Nothing opened, so nobody will ever take this id: do not keep the content.
      await ready;
      panelTabs.delete(id);
      await deps.store.discard(id).catch(() => undefined);
      throw error;
    } finally {
      pending.delete(id);
    }
  }

  async function onMenuClick(info: MenuClick, tabId: number | undefined): Promise<void> {
    const entry = findEntry(info.menuItemId);
    if (entry === undefined) return;
    const settings = settingsCache ?? (await loadSettingsOnce());
    const ctx: Context = { tool: entry.tool, pageUrl: info.pageUrl };
    if (entry.kind === "text") {
      await handoff(
        () => Promise.resolve(buildTextPayload(info.selectionText, ctx)),
        entry.tool,
        settings.openIn,
        tabId,
      );
      return;
    }
    const srcUrl = info.srcUrl;
    if (srcUrl === undefined) return;
    const read = async (): Promise<Stored> => {
      // The timeout aborts the request itself, not only the wait for it; so does leaving with an answer.
      const controller = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<Stored>((resolve) => {
        timer = setTimeout(() => {
          controller.abort();
          resolve(errorPayload("unreadable", ctx));
        }, IMAGE_READ_TIMEOUT_MS);
      });
      try {
        return await Promise.race([
          readImage(srcUrl, ctx, deps.readers(tabId, info.frameId), controller.signal),
          timeout,
        ]);
      } finally {
        clearTimeout(timer);
        controller.abort();
      }
    };
    await handoff(read, entry.tool, settings.openIn, tabId);
  }

  /** The toolbar button (no popup set): Morph's home. */
  async function onActionClicked(tabId: number | undefined): Promise<void> {
    const settings = settingsCache ?? (await loadSettingsOnce());
    await deps.open(openUrl(deps.morphOrigin), settings.openIn, tabId);
  }

  /** Opens a tool (popup, omnibox), with typed text when there is some. */
  async function openTool(toolId: string | undefined, text: string, tabId: number | undefined, forceTab = false) {
    const settings = settingsCache ?? (await loadSettingsOnce());
    const openIn: OpenIn = forceTab ? "tab" : settings.openIn;
    if (text === "") {
      if (toolId !== undefined) await deps.remember(toolId).catch(() => undefined);
      await deps.open(openUrl(deps.morphOrigin, undefined, toolId), openIn, tabId);
      return;
    }
    await handoff(() => Promise.resolve(buildTextPayload(text, { tool: toolId })), toolId, openIn, tabId);
  }

  /** onInputEntered: `<tool> [text]`; a new-tab disposition (Shift or Alt+Enter) opens a tab. */
  async function onOmniboxEntered(input: string, newTab: boolean, tabId: number | undefined): Promise<void> {
    const { tool, text } = parseInput(input, TOOLS);
    await openTool(tool?.id, text, tabId, newTab);
  }

  /**
   * The answer to an external message, or undefined for a sender that is not Morph (no answer at all, so a look-alike
   * page learns nothing, not even that an id exists).
   */
  async function onExternalMessage(message: unknown, senderOrigin: unknown): Promise<TakeResponse | undefined> {
    if (!isAllowedOrigin(senderOrigin, deps.localMorph, deps.devMorph)) return undefined;
    const request = parseTakeRequest(message);
    if (isFailure(request)) return request;
    await pending.get(request.id);
    // Whoever sweeps first, an expired record is never handed out (take checks the age as well).
    const stored = await deps.store.take(request.id);
    releasePanel(request.id, stored?.panelTabId);
    return stored === undefined ? failure("gone") : toResponse(stored);
  }

  return { onMenuClick, onActionClicked, onOmniboxEntered, onExternalMessage, openTool, setSettings };
}
