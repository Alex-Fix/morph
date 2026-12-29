// The service worker's behaviour, with every browser dependency passed in (see background/index.ts for the wiring).
import {
  CAPTURE_COMMANDS,
  PICKER_TIMEOUT_MS,
  captureName,
  encodeWithinLimit,
  parseRegionMessage,
  type CaptureFormat,
  type CaptureMode,
  type Region,
} from "./capture.ts";
import { OPEN_HOME_COMMAND, OPEN_SELECTION_COMMAND } from "./commands.ts";
import { readImage, type ImageReaders } from "./image-read.ts";
import { findEntry, type MenuEntry } from "./menus.ts";
import { buildQrPayload, isQrAddress, QR_TOOL } from "./qr.ts";
import type { ActionId } from "./actions.ts";
import { jobAddress, type Finder } from "./finder.ts";
import { isAllowedOrigin } from "./origins.ts";
import { openUrl, type Opened } from "./open.ts";
import type { SelectionSnapshot } from "./selection-page.ts";
import {
  buildImagePayload,
  buildTextPayload,
  entered,
  errorPayload,
  type Context,
  type Stored,
  toResponse,
} from "./payload.ts";
import {
  PAYLOAD_TTL_MS,
  failure,
  isFailure,
  isPutbackRequest,
  parsePutbackRequest,
  parseTakeRequest,
  parseToolsRequest,
  putbackFailure,
  toolsOk,
  toolsUnsupported,
  type ToolsResponse,
  type PutbackResponse,
  type TakeResponse,
} from "./protocol.ts";
import type { ApplyOutcome } from "./putback-page.ts";
import type { SettingsHint } from "./settings-hint.ts";
import type { PutbackStore } from "./putback-store.ts";
import type { PayloadStore } from "./store.ts";
import { UNITS_TOOL, type UnitAnswer } from "./units.ts";
import { normalizeSynced, type Kind, type OpenIn, type Settings, type SyncedTools } from "./settings.ts";

/** An image that takes longer than this to read is reported as unreadable instead of keeping Morph waiting. */
export const IMAGE_READ_TIMEOUT_MS = 20_000;

export interface Deps {
  /** A development build also accepts a local Morph (origins.ts LOCAL_ORIGIN); the store build passes undefined. */
  localMorph: RegExp | undefined;
  /** The exact MORPH_ORIGIN of a development build (a LAN dev site); undefined in the store build. */
  devMorph?: string | undefined;
  /** Where Morph opens. */
  morphOrigin: string;
  /** The search behind the address bar, in the browser's language. Answers at once. */
  finder(): Finder;
  store: PayloadStore;
  /** The one-time put-back records (a tab, a frame, an expiry; no content). */
  putbacks: PutbackStore;
  loadSettings(): Promise<Settings>;
  /**
   * Calls `then` with the copy of the settings that the browser keeps while the worker sleeps (settings-hint.ts;
   * undefined when there is none), inside an extension API callback, where the click still counts for `sidePanel.open`.
   */
  peekSettings(then: (hint: SettingsHint | undefined) => void): void;
  readers(tabId: number | undefined, frameId: number | undefined): ImageReaders;
  /** `keepPage`: a panel that is open stays on what it shows (no address is set). */
  open(url: string, openIn: OpenIn, tabId: number | undefined, keepPage?: boolean): Promise<Opened>;
  /**
   * Calls `then`, inside an extension API callback (see peekSettings), with the one-time id the tab's side panel is open
   * on; undefined when it is closed, shows something else, or the browser cannot tell.
   */
  panelHandover(tabId: number, then: (id: string | undefined) => void): void;
  /** Remembers that Morph got nothing useful for an id, and tells it again (failed-store.ts). */
  noteFailed(id: string): Promise<void>;
  handoverFailed(id: string): Promise<boolean>;
  /** Loads Morph's home in the tab's panel, if it is still on that id. */
  dropHandover(tabId: number, id: string): Promise<void>;
  /**
   * Takes the visible area of the window's active tab, once, and then calls `then` inside the browser's callback: the
   * picture exists, so a panel that opens now cannot change it, and the click still counts (see peekSettings). `shot`
   * gives the PNG, not size-limited here, or rejects on a blocked page.
   */
  captureVisible(windowId: number | undefined, then: (shot: Promise<Uint8Array>) => void): void;
  /** Encodes that PNG in `format`, cut to `region` when given (cropBox does the maths); undefined if it cannot. */
  render(image: Uint8Array, region: Region | undefined, format: CaptureFormat): Promise<Uint8Array | undefined>;
  /**
   * Like `open`, for an address that is known later: the panel is opened first (inside the shortcut's gesture) and
   * pointed at the address once it resolves; a tab waits for it. The address promise never rejects.
   */
  openLater(address: Promise<string>, openIn: OpenIn, tabId: number | undefined): Promise<Opened>;
  /**
   * Only after the "open on the selection" shortcut: runs readSelection in the tab's frames (activeTab, granted by the
   * shortcut) and returns the frame that has a selection (the focused one first); undefined when there is none or the
   * page is blocked. Called before the panel opens so the page's selection and focus are as the person left them.
   */
  readSelection(tabId: number): Promise<(SelectionSnapshot & { frameId: number }) | undefined>;
  /** The tool name last used for a kind of content (a name only), or undefined. */
  lastTool(kind: Kind): Promise<string | undefined>;
  /** Remembers a tool name for a kind of content (never content). */
  rememberKind(kind: Kind, tool: string): Promise<void>;
  /**
   * Calls `then`, inside an extension API callback (see peekSettings), with the tab in front. Its address is known only
   * after the person used Morph on that tab.
   */
  frontTab(then: (tab: CaptureTab | undefined) => void): void;
  /** The id of the active tab of a window. */
  activeTabId(windowId: number | undefined): Promise<number | undefined>;
  /** Records a live picker in a tab, valid until the given time (ms). */
  armPicker(tabId: number, until: number): Promise<void>;
  /** True once for a tab with a live picker, then forgets it. */
  takePicker(tabId: number): Promise<boolean>;
  /**
   * Injects the region picker into the tab (only after the person asked for it). `then` is called inside the browser's
   * callback (see peekSettings) with false on a page the browser blocks.
   */
  startPicker(tabId: number, then: (started: boolean) => void): void;
  /** Deletes expired payloads (background/index.ts). */
  sweepExpired(): Promise<void>;
  /**
   * Only after the click on a Morph entry for a selection in an editable field: remembers that field in the page under
   * `id` (see putback-page.ts). True when the focused element was an editable field with a selection.
   */
  markTarget(tabId: number, frameId: number, id: string, selectionText: string): Promise<boolean>;
  /** The page tab as it is now (it may have been dragged to another window); undefined when it is gone. */
  pageTab(tabId: number): Promise<{ windowId: number; active: boolean; windowFocused: boolean } | undefined>;
  /** Replaces the marked selection with `text` in the page; throws when the tab or frame cannot be reached. */
  applyPutback(tabId: number, frameId: number, id: string, text: string): Promise<ApplyOutcome>;
  /** Brings the tab (and its window) to the front, best effort. */
  focusTab(tabId: number, windowId: number): Promise<void>;
  remember(toolId: string): Promise<void>;
  /** The tool ids Morph last sent (ids only). */
  loadSynced(): Promise<SyncedTools>;
  /** Stores the tool ids Morph sent (already checked against the tool list). */
  saveSynced(synced: SyncedTools): Promise<void>;
  /** Forgets the stored tool ids. */
  clearSynced(): Promise<void>;
  /** Rebuilds the context menu (serialised with every other rebuild). */
  rebuildMenus(): Promise<void>;
  newId(): string;
}

export interface MenuClick {
  menuItemId: string | number;
  srcUrl?: string | undefined;
  selectionText?: string | undefined;
  pageUrl?: string | undefined;
  /** The address of the link that was right-clicked. */
  linkUrl?: string | undefined;
  frameId?: number | undefined;
  /** True when the click was on an editable element (a text field, a textarea, contentEditable). */
  editable?: boolean | undefined;
}

/** The parts of a tab the capture needs. The address is only ever reduced to its host name. */
export interface CaptureTab {
  /** Whether it is the tab in front of its window. */
  active?: boolean | undefined;
  id?: number | undefined;
  windowId?: number | undefined;
  url?: string | undefined;
}

/** The tab a message came from, when it came from a tab (the side panel has none). */
export interface SenderTab {
  id?: number | undefined;
  windowId?: number | undefined;
}

/** Whether a region may be captured. */
interface CaptureCheck {
  /** True once it is known that it may not. */
  refused(): boolean;
  /** Called when the picture was taken: looks once more and gives the verdict. */
  afterShot(): Promise<boolean>;
}

export function createHandlers(deps: Deps) {
  /** Payloads still being read: Morph's take waits for them, so the panel can open inside the click. */
  const pending = new Map<string, Promise<void>>();
  /**
   * Settings kept in memory (filled by the first load and by `setSettings` when the settings page saves), so a click
   * can open Morph in the same turn as the click, without waiting for IndexedDB first.
   */
  let settingsCache: Settings | undefined;
  /** The browser's copy of two settings, until the real ones are loaded (a click that woke the worker). */
  let hint: SettingsHint | undefined;
  /** Tabs with a region capture under way: one at a time, so repeated messages cannot pile up captures. */
  const delivering = new Set<number>();
  /** The synced-tools messages, one after the other. */
  let toolsChain: Promise<void> = Promise.resolve();

  function setSettings(settings: Settings): void {
    settingsCache = settings;
  }

  async function loadSettingsOnce(): Promise<Settings> {
    settingsCache ??= await deps.loadSettings();
    return settingsCache;
  }

  /**
   * Asks for the browser's copy of the settings when they are not loaded yet. Called in the turn of the click, before
   * another API call that also has to answer in a callback: the answers arrive in the order asked, so the copy is there
   * when that callback runs. (Only one callback deep does a click still count.)
   */
  function primeSettings(): void {
    if (settingsCache !== undefined || hint !== undefined) return;
    deps.peekSettings((peeked) => {
      hint = peeked;
    });
  }

  /**
   * Runs `run` with the settings while `sidePanel.open` is still allowed: at once when they are known, else in the
   * callback that brings the browser's copy. Only without a copy (the very first event after an install or a browser
   * start) does it wait for IndexedDB; the browser may then refuse the panel and Morph opens in a tab.
   */
  function withSettings(run: (settings: SettingsHint) => Promise<void>): Promise<void> {
    const known = settingsCache ?? hint;
    if (known !== undefined) return run(known);
    return new Promise((resolve, reject) => {
      deps.peekSettings((peeked) => {
        hint = peeked;
        const now = settingsCache ?? peeked;
        (now === undefined ? loadSettingsOnce().then(run) : run(now)).then(resolve, reject);
      });
    });
  }

  /** Keeps a payload for Morph's take, for its lifetime. */
  function stash(id: string, built: Promise<Stored>, panelTab: number | undefined): Promise<void> {
    return built
      .catch((): Stored => errorPayload("unreadable", {}))
      .then((stored) => deps.store.put(id, panelTab === undefined ? stored : { ...stored, panelTabId: panelTab }))
      .then(() => {
        // A worker that is still alive after the lifetime cleans up; one that went to sleep cleans up when it wakes
        // (background/index.ts sweeps at every start).
        setTimeout(() => {
          void deps.sweepExpired().catch(() => undefined);
        }, PAYLOAD_TTL_MS + 1000);
      })
      .catch(() => undefined);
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
    kind?: Kind,
  ): Promise<void> {
    const id = deps.newId();
    const panelTab = openIn === "panel" ? tabId : undefined;
    const ready = stash(id, build(), panelTab);
    pending.set(id, ready);
    try {
      const remembered =
        toolId === undefined
          ? undefined
          : Promise.all([
              deps.remember(toolId),
              kind === undefined ? undefined : deps.rememberKind(kind, toolId),
            ]).catch(() => undefined);
      await deps.open(openUrl(deps.morphOrigin, id, toolId), openIn, tabId);
      await Promise.all([ready, remembered]);
    } catch (error) {
      // Nothing opened, so nobody will ever take this id: do not keep the content.
      await ready;
      await deps.store.discard(id).catch(() => undefined);
      throw error;
    } finally {
      pending.delete(id);
    }
  }

  /**
   * Takes the picture first and only then opens Morph, in the callback that says the picture is there: a side panel that
   * opened first would narrow the page and the capture would show a different layout, and a panel that opened any later
   * would be refused (the click no longer counts). The crop and the encoding go on while Morph loads.
   * A page the browser blocks gives the "blocked" state, not an error. With a `check`, a refused picture is dropped:
   * nothing opens when that is known by now, else (the check is slower than the capture) Morph shows "blocked".
   */
  function deliverCapture(tab: CaptureTab, region?: Region, check?: CaptureCheck): Promise<void> {
    primeSettings();
    return new Promise((resolve, reject) => {
      deps.captureVisible(tab.windowId, (shot) => {
        // Handled where it is read; the settings may have to load first.
        shot.catch(() => undefined);
        if (check?.refused() === true) {
          resolve();
          return;
        }
        withSettings((settings) => {
          const tool = settings.captureTool === "" ? undefined : settings.captureTool;
          const ctx: Context = { tool, pageUrl: tab.url };
          const build = async (): Promise<Stored> => {
            try {
              if (check !== undefined && !(await check.afterShot())) return errorPayload("blocked", ctx);
              // One capture (the call is rate-limited and a second one could show another frame); JPEG is made from the
              // same image.
              const image = await shot;
              const encoded = await encodeWithinLimit((format) => deps.render(image, region, format));
              return encoded === undefined
                ? errorPayload("blocked", ctx)
                : buildImagePayload(encoded.bytes, "", ctx, captureName(encoded.format));
            } catch {
              return errorPayload("blocked", ctx);
            }
          };
          return handoff(build, tool, settings.openIn, tab.id);
        }).then(resolve, reject);
      });
    });
  }

  /** "Capture visible area" or "Capture a region" from a menu entry, the popup or a shortcut. */
  function capture(mode: CaptureMode, tab: CaptureTab): Promise<void> {
    const tabId = tab.id;
    if (tabId === undefined) return Promise.resolve();
    if (mode === "visible") return deliverCapture(tab);
    primeSettings();
    return new Promise((resolve, reject) => {
      // The drag takes far longer than this write, so the picker's message finds it.
      const arming = deps.armPicker(tabId, Date.now() + PICKER_TIMEOUT_MS + 5000).catch(() => undefined);
      deps.startPicker(tabId, (started) => {
        if (started) {
          arming.then(resolve, reject);
          return;
        }
        void arming.then(() => deps.takePicker(tabId)).catch(() => undefined);
        withSettings((settings) => {
          const tool = settings.captureTool === "" ? undefined : settings.captureTool;
          return handoff(
            () => Promise.resolve(errorPayload("blocked", { tool, pageUrl: tab.url })),
            tool,
            settings.openIn,
            tabId,
          );
        }).then(resolve, reject);
      });
    });
  }

  /**
   * The picker's message from the page: only from this extension's own script in the top frame of the tab in front. The
   * capture starts in the same turn, because the drag counts as the click only now, so the checks run alongside: a
   * picker was put into that tab (once), and the tab is in front both before and after the picture was taken (the
   * browser photographs whatever tab is in front). The picture is kept only if all of them hold.
   */
  async function onRegionMessage(
    message: unknown,
    sender: { tab?: CaptureTab | undefined; frameId?: number | undefined },
  ): Promise<boolean> {
    const region = parseRegionMessage(message);
    const tab = sender.tab;
    const tabId = tab?.id;
    if (region === undefined || tab === undefined || tabId === undefined) return false;
    if (sender.frameId !== undefined && sender.frameId !== 0) return false;
    if (tab.active !== true || delivering.has(tabId)) return false;
    delivering.add(tabId);
    try {
      const inFront = () =>
        deps.activeTabId(tab.windowId).then(
          (active) => active === tabId,
          () => false,
        );
      let allowed: boolean | undefined;
      const before = Promise.all([inFront(), deps.takePicker(tabId).catch(() => false)]).then((checks) => {
        allowed = checks.every(Boolean);
        return allowed;
      });
      await deliverCapture(tab, region, {
        refused: () => allowed === false,
        afterShot: async () => {
          const after = inFront();
          allowed = (await before) && (await after);
          return allowed;
        },
      });
      await before;
      return allowed === true;
    } finally {
      delivering.delete(tabId);
    }
  }

  /**
   * "Open Morph on the selection" (a shortcut, so activeTab is granted for this tab). Order matters:
   * 1. the selection is read first (queued in the browser before anything else: opening a panel could move focus),
   * 2. the panel is opened in the same turn, before waiting for the selection (sidePanel.open needs the gesture),
   * 3. when the selection is known the panel is pointed at it: a text or image selection goes through the usual
   *    one-time id and the tool is the one last used for that kind (the response's `tool` wins over the address);
   *    no selection opens the tool last used without content, or the home page.
   * A page the browser blocks (chrome://, the Web Store) has no readable selection and opens the home page.
   */
  function openOnSelection(tab: CaptureTab): Promise<void> {
    const tabId = tab.id;
    if (tabId === undefined) return Promise.resolve();
    const reading = deps.readSelection(tabId).catch(() => undefined);
    return withSettings((settings) => openWhenRead(tab, tabId, reading, settings));
  }

  async function openWhenRead(
    tab: CaptureTab,
    tabId: number,
    reading: ReturnType<Deps["readSelection"]>,
    settings: SettingsHint,
  ): Promise<void> {
    const id = deps.newId();
    const panelTab = settings.openIn === "panel" ? tabId : undefined;
    const held: { ready?: Promise<void> } = {};
    const address = (async (): Promise<string> => {
      try {
        const selection = await reading;
        const kind: Kind = selection === undefined ? "none" : selection.text !== "" ? "text" : "image";
        const tool = await deps.lastTool(kind).catch(() => undefined);
        if (selection === undefined) return openUrl(deps.morphOrigin, undefined, tool);
        const ctx: Context = { tool, pageUrl: tab.url };
        const build =
          selection.text !== ""
            ? Promise.resolve(buildTextPayload(selection.text, ctx))
            : readImageWithTimeout(selection.imageSrc ?? "", ctx, tabId, selection.frameId);
        held.ready = stash(id, build, panelTab);
        pending.set(id, held.ready);
        return openUrl(deps.morphOrigin, id, undefined);
      } catch {
        return openUrl(deps.morphOrigin);
      }
    })();
    try {
      await deps.openLater(address, settings.openIn, tabId);
      await held.ready;
    } catch (error) {
      await address;
      await held.ready;
      await deps.store.discard(id).catch(() => undefined);
      throw error;
    } finally {
      pending.delete(id);
    }
  }

  /** A shortcut from the manifest's `commands`. */
  async function onCommand(command: string, tab: CaptureTab | undefined): Promise<void> {
    if (tab === undefined) return;
    if (command === OPEN_SELECTION_COMMAND) {
      await openOnSelection(tab);
      return;
    }
    if (command === OPEN_HOME_COMMAND) {
      await onActionClicked(tab.id);
      return;
    }
    const mode = Object.hasOwn(CAPTURE_COMMANDS, command) ? CAPTURE_COMMANDS[command] : undefined;
    if (mode !== undefined) await capture(mode, tab);
  }

  /**
   * The selection came from an editable field: remember the field in the page and the tab here, under a new one-time id
   * that goes to Morph with the text. Anything that does not work simply leaves the id out (no "Put result back").
   */
  async function withPutback(
    stored: Stored,
    info: MenuClick,
    tabId: number | undefined,
    windowId: number | undefined,
  ): Promise<Stored> {
    if (stored.kind !== "text" || info.editable !== true || tabId === undefined || windowId === undefined)
      return stored;
    const frameId = info.frameId ?? 0;
    const id = deps.newId();
    try {
      // The injection is the first thing queued, before Morph opens (an opening panel can move focus), and it refuses a
      // field whose selection is not the text the browser reported.
      const marked = deps.markTarget(tabId, frameId, id, info.selectionText ?? "").catch(() => false);
      await deps.putbacks.put(id, { tabId, windowId, frameId });
      if (await marked) return { ...stored, putback: id };
    } catch {
      // no put-back for this one
    }
    await deps.putbacks.discard(id).catch(() => undefined);
    return stored;
  }

  async function readImageWithTimeout(
    srcUrl: string,
    ctx: Context,
    tabId: number | undefined,
    frameId: number | undefined,
  ): Promise<Stored> {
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
      return await Promise.race([readImage(srcUrl, ctx, deps.readers(tabId, frameId), controller.signal), timeout]);
    } finally {
      clearTimeout(timer);
      controller.abort();
    }
  }

  function onMenuClick(info: MenuClick, tabId: number | undefined, tab?: CaptureTab): Promise<void> {
    const entry = findEntry(info.menuItemId);
    if (entry === undefined) return Promise.resolve();
    // A capture has its own API callback to open Morph in.
    if (entry.capture !== undefined)
      return capture(entry.capture, { id: tabId, windowId: tab?.windowId, url: info.pageUrl ?? tab?.url });
    return withSettings((settings) => openEntry(entry, info, tabId, tab, settings));
  }

  async function openEntry(
    entry: MenuEntry,
    info: MenuClick,
    tabId: number | undefined,
    tab: CaptureTab | undefined,
    settings: SettingsHint,
  ): Promise<void> {
    if (entry.qr !== undefined) {
      const pageUrl = info.pageUrl ?? tab?.url;
      await openQr(entry.qr, entry.qr === "link" ? info.linkUrl : pageUrl, pageUrl, settings.openIn, tabId);
      return;
    }
    // A synced tool on a plain page: open the tool itself, with no content.
    if (entry.kind === "page") {
      await openTool(entry.tool, "", tabId);
      return;
    }
    const ctx: Context = { tool: entry.tool, pageUrl: info.pageUrl };
    if (entry.kind === "text") {
      await handoff(
        async () => withPutback(buildTextPayload(info.selectionText, ctx), info, tabId, tab?.windowId),
        entry.tool,
        settings.openIn,
        tabId,
        "text",
      );
      return;
    }
    const srcUrl = info.srcUrl;
    if (srcUrl === undefined) return;
    const read = (): Promise<Stored> => readImageWithTimeout(srcUrl, ctx, tabId, info.frameId);
    await handoff(read, entry.tool, settings.openIn, tabId, "image");
  }

  /**
   * The address (nothing stripped) through the one-time handoff like any other text. Not remembered as "the tool last
   * used for text" (the keyboard shortcut would then open a selection in the QR tool).
   */
  function openQr(
    via: "page" | "link",
    address: string | undefined,
    pageUrl: string | undefined,
    openIn: OpenIn,
    tabId: number | undefined,
  ): Promise<void> {
    // A refused address names no tool: nothing is remembered as "recently used" and Morph shows its plain error.
    const tool = isQrAddress(address) ? QR_TOOL : undefined;
    return handoff(() => Promise.resolve(buildQrPayload(address, via, { tool, pageUrl })), tool, openIn, tabId);
  }

  /**
   * An action from the address bar or the popup, on the tab in front. `known` is that tab as far as the caller knows
   * it. The tab is asked for once more, now that the person's choice gives access to its address, in the same turn as
   * the capture, so Morph still opens one callback deep. `newTab` (Alt+Enter) counts for the QR code only:
   * captures follow the setting everywhere.
   */
  function onPageAction(action: ActionId, known?: CaptureTab, newTab = false): Promise<void> {
    const tab: CaptureTab = { ...known };
    /** For the QR code: only what the browser says now, never the shortened address the popup knows. */
    let address: string | undefined;
    primeSettings();
    return new Promise((resolve, reject) => {
      const start = (): Promise<void> => {
        if (action === "capture-region") return capture("region", tab);
        if (action === "capture-visible") return deliverCapture(tab);
        return withSettings((settings) => openQr("page", address, address, newTab ? "tab" : settings.openIn, tab.id));
      };
      // The visible area needs no tab id, the picker needs only that; the QR code needs the address.
      const waits = action === "qr-page" || (action === "capture-region" && tab.id === undefined);
      deps.frontTab((front) => {
        if (tab.id === undefined || tab.id === front?.id) {
          Object.assign(tab, front);
          address = front?.url;
        }
        if (waits) start().then(resolve, reject);
      });
      if (!waits) start().then(resolve, reject);
    });
  }

  /**
   * The toolbar button (no popup set) and its shortcut: Morph's home. A panel that is open on handed-over content keeps
   * it: loading the home page there would throw the person's work away. A panel on a hand-over that failed has none, so
   * it goes to the home page; that is a database read, so it comes after the panel was opened.
   */
  function onActionClicked(tabId: number | undefined): Promise<void> {
    const openHome = (shown?: string) =>
      withSettings(async (settings) => {
        const keep = shown !== undefined;
        const opened = await deps.open(openUrl(deps.morphOrigin), settings.openIn, tabId, keep);
        if (!keep || opened !== "panel" || tabId === undefined) return;
        if (await deps.handoverFailed(shown).catch(() => false)) await deps.dropHandover(tabId, shown);
      });
    if (tabId === undefined) return openHome();
    primeSettings();
    return new Promise((resolve, reject) => {
      deps.panelHandover(tabId, (shown) => {
        openHome(shown).then(resolve, reject);
      });
    });
  }

  /** An answer opens the converter filled in. Not "the tool last used for text": Alt+M would open selections there. */
  function openAnswer(answer: UnitAnswer, tabId: number | undefined, newTab: boolean): Promise<void> {
    const build = () => Promise.resolve(entered(buildTextPayload(answer.handover, { tool: UNITS_TOOL })));
    return withSettings((settings) => handoff(build, UNITS_TOOL, newTab ? "tab" : settings.openIn, tabId));
  }

  /** Opens a tool, with typed text when there is some. */
  function openTool(toolId: string | undefined, text: string, tabId: number | undefined, forceTab = false) {
    if (text === "") return openPage(openUrl(deps.morphOrigin, undefined, toolId), toolId, tabId, forceTab);
    return withSettings((settings) =>
      handoff(
        () => Promise.resolve(entered(buildTextPayload(text, { tool: toolId }))),
        toolId,
        forceTab ? "tab" : settings.openIn,
        tabId,
        "text",
      ),
    );
  }

  /** Opens a page of Morph without content: a tool, one of its tabs, or the home page. */
  function openPage(url: string, toolId: string | undefined, tabId: number | undefined, forceTab: boolean) {
    return withSettings(async (settings) => {
      // Opened first: remembering the tool is a database write, and the panel must not wait for it.
      const opened = deps.open(url, forceTab ? "tab" : settings.openIn, tabId);
      if (toolId !== undefined) {
        await deps.remember(toolId).catch(() => undefined);
        await deps.rememberKind("none", toolId).catch(() => undefined);
      }
      await opened;
    });
  }

  /** onInputEntered: typed text or the id of a chosen row; a new-tab disposition (Alt+Enter) opens a tab. */
  function onOmniboxEntered(input: string, newTab: boolean, tab: CaptureTab | undefined): Promise<void> {
    const target = deps.finder().target(input);
    if (target.kind === "action") return onPageAction(target.action.id, tab, newTab);
    const open = (tabId: number | undefined) => {
      if (target.kind === "answer") return openAnswer(target.answer, tabId, newTab);
      return target.kind === "job"
        ? openPage(jobAddress(deps.morphOrigin, target.job), target.job.tool, tabId, newTab)
        : openTool(target.kind === "tool" ? target.tool.id : undefined, target.text, tabId, newTab);
    };
    if (tab?.id !== undefined) return open(tab.id);
    primeSettings();
    return new Promise((resolve, reject) => {
      deps.frontTab((front) => {
        open(front?.id).then(resolve, reject);
      });
    });
  }

  /**
   * The answer to an external message, or undefined for a sender that is not Morph (no answer at all, so a look-alike
   * page learns nothing, not even that an id exists).
   */
  async function onExternalMessage(
    message: unknown,
    senderOrigin: unknown,
    senderTab?: SenderTab,
  ): Promise<TakeResponse | PutbackResponse | ToolsResponse | undefined> {
    if (!isAllowedOrigin(senderOrigin, deps.localMorph, deps.devMorph)) return undefined;
    const type = typeof message === "object" && message !== null ? (message as { type?: unknown }).type : undefined;
    if (type === "morph.putback") return onPutback(message, senderTab);
    if (type === "morph.tools") return onTools(message);
    const request = parseTakeRequest(message);
    if (isFailure(request)) return request;
    await pending.get(request.id);
    // Whoever sweeps first, an expired record is never handed out (take checks the age as well).
    const stored = await deps.store.take(request.id);
    // The panel's address is left alone: changing it would reload the panel and lose what Morph just took (open.ts).
    const response = stored === undefined ? failure("gone") : toResponse(stored);
    // Not "unreadable": Morph asks for the image there, and the one the person gives it is work to keep.
    if (!response.ok && response.error !== "unreadable") void deps.noteFailed(request.id).catch(() => undefined);
    return response;
  }

  /** Whether Morph has yet to take this id. */
  async function isWaiting(id: string): Promise<boolean> {
    return pending.has(id) || (await deps.store.has(id));
  }

  /**
   * Morph tells which tools the person pinned and used lately (ids only). Ignored, but answered, while the setting is
   * off. Ids that are not in the tool list are dropped, the lists are capped, and the menu is rebuilt only when the
   * stored lists actually changed (Morph may repeat itself on every page load).
   */
  function onTools(message: unknown): Promise<ToolsResponse> {
    const request = parseToolsRequest(message);
    if (request === undefined) return Promise.resolve(toolsUnsupported);
    // One at a time, so two messages cannot interleave their read, write and rebuild.
    const run = toolsChain.then(async (): Promise<ToolsResponse> => {
      const settings = settingsCache ?? (await loadSettingsOnce());
      if (!settings.syncTools) return toolsOk;
      const next = normalizeSynced(request);
      const before = await deps.loadSynced().catch((): SyncedTools => ({ pinned: [], recent: [] }));
      if (JSON.stringify(before) === JSON.stringify(next)) return toolsOk;
      // The cache can be stale (the settings page saved "off" and its message has not arrived yet): the stored
      // setting is read again right before the write, and nothing is written when it is off.
      if (!(await deps.loadSettings()).syncTools) return toolsOk;
      await deps.saveSynced(next);
      await deps.rebuildMenus().catch(() => undefined);
      return toolsOk;
    });
    toolsChain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  /**
   * The settings page saved. Refreshes the cached settings; when the tools setting is off, the stored list is cleared
   * in the same queue as the messages, so a message that read the setting earlier cannot write after the clear.
   */
  function onSettingsChanged(): Promise<void> {
    const run = toolsChain.then(async () => {
      const settings = await deps.loadSettings();
      settingsCache = settings;
      if (!settings.syncTools) await deps.clearSynced();
    });
    toolsChain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  /**
   * Morph asks to write its result into the field the selection came from. Checks, in order: the id exists (once),
   * the page tab is the one the person is looking at (or Morph is the tab in front in that window), then the page
   * function checks the field and that the selected text is unchanged. Nothing is written otherwise.
   */
  async function onPutback(message: unknown, senderTab: SenderTab | undefined): Promise<PutbackResponse> {
    const request = parsePutbackRequest(message);
    if (!isPutbackRequest(request)) return request;
    const record = await deps.putbacks.take(request.id);
    if (record === undefined) return putbackFailure("gone");
    // Where the page tab is now, not where it was: it may have been dragged to another window.
    const page = await deps.pageTab(record.tabId).catch(() => undefined);
    if (page === undefined) return putbackFailure("gone");
    const onPage = page.active && page.windowFocused;
    // Morph in a tab of that same window: that tab is the one in front, and the page tab is brought back afterwards.
    let fromMorphTab = false;
    if (!onPage && senderTab?.id !== undefined && senderTab.windowId === page.windowId && page.windowFocused) {
      fromMorphTab = (await deps.activeTabId(page.windowId).catch(() => undefined)) === senderTab.id;
    }
    if (!onPage && !fromMorphTab) {
      // Nothing was written: the person can go back to the page and try again with the same id.
      await deps.putbacks.restore(request.id, record).catch(() => undefined);
      return putbackFailure("inactive");
    }
    let outcome: ApplyOutcome;
    try {
      outcome = await deps.applyPutback(record.tabId, record.frameId, request.id, request.text);
    } catch {
      return putbackFailure("gone");
    }
    if (outcome !== "ok") return putbackFailure(outcome);
    if (!onPage) await deps.focusTab(record.tabId, page.windowId).catch(() => undefined);
    return { ok: true, v: 1 };
  }

  return {
    capture,
    onCommand,
    onRegionMessage,
    onMenuClick,
    onActionClicked,
    onPageAction,
    onOmniboxEntered,
    onExternalMessage,
    openTool,
    isWaiting,
    primeSettings,
    setSettings,
    onSettingsChanged,
  };
}
