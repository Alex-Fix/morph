// The service worker: registers the listeners and builds the real browser dependencies for handlers.ts.
import { createApplier } from "../apply.ts";
import { CLEAN_UP_MESSAGE, createCleanUp } from "../clean-up.ts";
import { MIN_REGION_PX, PICKER_TIMEOUT_MS, REGION_MESSAGE } from "../capture.ts";
import { pickRegion } from "../picker.ts";
import { captureVisible, render } from "./capture-canvas.ts";
import { armPicker, takePicker } from "../picker-state.ts";
import { findAction } from "../actions.ts";
import { createHandlers, type CaptureTab, type Deps } from "../handlers.ts";
import { noteFailed, wasFailed } from "../failed-store.ts";
import { fetchBytes, pageReadImage, type ImageReaders, type ReadResult } from "../image-read.ts";
import { newId } from "../ids.ts";
import { onInstalled } from "../install.ts";
import { createFinder, type Finder } from "../finder.ts";
import { buildSuggestions, describeEnter } from "../omnibox.ts";
import { LOCAL_ORIGIN } from "../origins.ts";
import { handoverId, openMorph, openMorphLater, resetHandover } from "../open.ts";
import { base64Decode } from "../payload.ts";
import { MAX_IMAGE_BYTES, MAX_TEXT_BYTES, PUTBACK_TTL_MS } from "../protocol.ts";
import {
  loadLastTools,
  loadRecent,
  loadSettings,
  loadSynced,
  rememberKind,
  rememberTool,
  saveSynced,
  clearSynced,
  type Settings,
} from "../settings.ts";
import { decodeHint, encodeHint } from "../settings-hint.ts";
import { readSelection } from "../selection-page.ts";
import { applyPutback, markTarget } from "../putback-page.ts";
import { createPutbackStore, MAX_PUTBACKS } from "../putback-store.ts";
import { createPayloadStore } from "../store.ts";
import { TOOLS } from "../tools.ts";
import { t } from "../i18n.ts";

// Replaced by esbuild (build.mjs): the development build accepts a local Morph and carries the test hook below.
declare const __DEV__: boolean;
declare const __MORPH_ORIGIN__: string;

/** Some Chromium browsers have no side panel: Morph then opens in tabs. */
const sidePanel = chrome.sidePanel as typeof chrome.sidePanel | undefined;
/** Chrome 142 and later report a closed side panel. */
const onPanelClosed = sidePanel?.onClosed;

/** Made at the first use: most worker starts need no search. */
let madeFinder: Finder | undefined;
const finder = (): Finder => (madeFinder ??= createFinder(t));

const store = createPayloadStore();
const putbacks = createPutbackStore();

function readers(tabId: number | undefined, frameId: number | undefined): ImageReaders {
  return {
    fetchImage: (url, credentials, signal) => fetchBytes(url, credentials, fetch, signal),
    hasHostPermission: async (origin) => {
      try {
        return await chrome.permissions.contains({ origins: [`${origin}/*`] });
      } catch {
        return false;
      }
    },
    // Only after the click: activeTab gives this tab for now, scripting runs one function in the clicked frame.
    readInPage: async (srcUrl): Promise<ReadResult> => {
      if (tabId === undefined) return undefined;
      try {
        const [injection] = await chrome.scripting.executeScript({
          target: { tabId, frameIds: [frameId ?? 0] },
          func: pageReadImage,
          args: [srcUrl, MAX_IMAGE_BYTES],
        });
        const result = injection?.result;
        if (result === null || result === undefined) return undefined;
        return "error" in result ? "too_large" : base64Decode(result.base64);
      } catch {
        return undefined;
      }
    },
  };
}

const deps: Deps = {
  localMorph: __DEV__ ? LOCAL_ORIGIN : undefined,
  devMorph: __DEV__ ? __MORPH_ORIGIN__ : undefined,
  morphOrigin: __MORPH_ORIGIN__,
  finder,
  store,
  putbacks,
  loadSettings,
  // Callbacks, not promises, here and below: a click still counts for sidePanel.open inside an extension API callback
  // (one deep), and no longer after a promise.
  peekSettings: (then) => {
    chrome.action.getBadgeBackgroundColor({}, (color) => {
      then(decodeHint(color));
    });
  },
  panelHandover: (tabId, then) => {
    if (sidePanel === undefined || onPanelClosed === undefined) {
      then(undefined);
      return;
    }
    sidePanel.getOptions({ tabId }, (options?: chrome.sidePanel.PanelOptions) => {
      // Read, so that a tab that is gone leaves no unchecked error.
      const failed = chrome.runtime.lastError !== undefined;
      then(failed ? undefined : handoverId(options?.path));
    });
  },
  readers,
  // Only after the click on a Morph entry for a selection in an editable field: activeTab (granted by that click) lets
  // one function run in the clicked frame. It looks at the focused field only and returns true or false.
  markTarget: async (tabId, frameId, id, selectionText) => {
    const [injection] = await chrome.scripting.executeScript({
      target: { tabId, frameIds: [frameId] },
      func: markTarget,
      args: [id, PUTBACK_TTL_MS, MAX_PUTBACKS, selectionText],
    });
    return injection?.result === true;
  },
  // Only when the person clicks "Put result back" in Morph, after the id, sender and tab checks in handlers.ts.
  applyPutback: async (tabId, frameId, id, text) => {
    const [injection] = await chrome.scripting.executeScript({
      target: { tabId, frameIds: [frameId] },
      func: applyPutback,
      args: [id, text],
    });
    const result = injection?.result;
    return result === "ok" || result === "changed" ? result : "gone";
  },
  focusTab: async (tabId, windowId) => {
    await chrome.tabs.update(tabId, { active: true });
    await chrome.windows.update(windowId, { focused: true });
  },
  captureVisible,
  render,
  pageTab: async (tabId) => {
    try {
      const tab = await chrome.tabs.get(tabId);
      const window = await chrome.windows.get(tab.windowId);
      return { windowId: tab.windowId, active: tab.active, windowFocused: window.focused };
    } catch {
      return undefined;
    }
  },
  // A callback, where Enter still counts for sidePanel.open. The address is there only because Enter or the popup gave
  // activeTab for that tab.
  frontTab: (then) => {
    chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
      then(tab === undefined ? undefined : { id: tab.id, windowId: tab.windowId, url: tab.url });
    });
  },
  activeTabId: async (windowId) => {
    const [active] = await chrome.tabs.query({ active: true, ...(windowId === undefined ? {} : { windowId }) });
    return active?.id;
  },
  armPicker,
  takePicker,
  // Only after the person chose "Capture a region": activeTab (granted by that click) lets one function run in the top
  // frame of that tab. It reads nothing; it draws the overlay and reports six numbers.
  startPicker: (tabId, then) => {
    chrome.scripting.executeScript(
      {
        target: { tabId },
        func: pickRegion,
        args: [
          { hint: t("pickerHint"), hintNoFocus: t("pickerHintNoFocus"), label: t("pickerLabel") },
          MIN_REGION_PX,
          PICKER_TIMEOUT_MS,
          REGION_MESSAGE,
        ],
      },
      () => {
        then(chrome.runtime.lastError === undefined);
      },
    );
  },
  open: (url, openIn, tabId, keepPage) => openMorph(chrome, url, openIn, tabId, keepPage),
  openLater: (address, openIn, tabId) => openMorphLater(chrome, address, openIn, tabId, wasFailed),
  noteFailed,
  handoverFailed: wasFailed,
  dropHandover: (tabId, id) => resetHandover(chrome, __MORPH_ORIGIN__, tabId, { id }),
  // Only after the "open on the selection" shortcut (activeTab): one function that returns the selected text or the
  // address of a selected image, in every frame the browser allows. Frames it refuses are skipped.
  readSelection: async (tabId) => {
    const results = await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      func: readSelection,
      args: [MAX_TEXT_BYTES],
    });
    const found = results.flatMap((r) => (r.result == null ? [] : [{ ...r.result, frameId: r.frameId }]));
    return found.find((r) => r.focused) ?? found[0];
  },
  lastTool: async (kind) => (await loadLastTools())[kind],
  rememberKind,
  sweepExpired: () => cleanUp(),
  remember: rememberTool,
  loadSynced,
  saveSynced,
  clearSynced,
  rebuildMenus: () => applyAll(true),
  newId,
};
const handlers = createHandlers(deps);

/** The toolbar button opens Morph (no popup), or the popup when the settings say so. Set at every start. */
async function applyToolbar(settings: Settings): Promise<void> {
  await chrome.action.setBadgeBackgroundColor({ color: encodeHint(settings) });
  await chrome.action.setPopup({ popup: settings.toolbar === "popup" ? "popup.html" : "" });
  // The panel's default page is Morph's home; a menu click sets a per-tab page with the one-time id.
  await sidePanel?.setOptions({ path: `${__MORPH_ORIGIN__}/`, enabled: true }).catch(() => undefined);
}

const applier = createApplier({
  loadSettings,
  loadSynced,
  removeAllMenus: () => chrome.contextMenus.removeAll(),
  createMenu: (item) =>
    new Promise((resolve) => {
      chrome.contextMenus.create(item, () => {
        // Reading lastError marks it as handled, so the console stays clean.
        resolve(chrome.runtime.lastError?.message);
      });
    }),
  applyToolbar,
  title: (key, substitution) => t(key, substitution),
  log: (message) => {
    console.warn(message);
  },
});
const applyAll = applier.applyAll;

/** Settings in the handlers' memory: the click handlers then open Morph without reading IndexedDB first. */
async function refreshSettings(): Promise<void> {
  handlers.setSettings(await loadSettings());
}

/**
 * Expired payloads are deleted. A worker that went to sleep cannot run the timer from handoff(), so this runs whenever
 * the worker wakes, and arms a timer for what still waits. The popup asks for it too. Only expired rows are touched, so a click that woke the worker is not disturbed. Morph
 * never took such a payload, so its panel shows nothing worth keeping: it goes back to the home page.
 */
const cleanUp = createCleanUp(store, (stored, id) => {
  if (stored.panelTabId !== undefined) void resetHandover(chrome, __MORPH_ORIGIN__, stored.panelTabId, { id });
});

// A closed panel goes back to Morph's home, so that opening it again does not load an address with a used one-time id.
// Not done earlier: changing the address reloads an open panel. Switching tabs hides a panel without closing it.
onPanelClosed?.addListener((info) => {
  if (info.tabId !== undefined)
    void resetHandover(chrome, __MORPH_ORIGIN__, info.tabId, { waiting: handlers.isWaiting });
});

// Every worker start loads the settings, sweeps expired payloads and re-applies the toolbar setting (setPopup is not
// kept across restarts). The queue in applyAll keeps this from interleaving with onInstalled's menu rebuild.
void refreshSettings().catch(() => undefined);
void cleanUp().catch(() => undefined);
void applyAll(false).catch(() => undefined);

chrome.runtime.onInstalled.addListener((details) => {
  onInstalled(details, {
    rebuildMenus: () => applyAll(true),
    cleanUp,
    openTab: (url) => chrome.tabs.create({ url }),
  });
});
chrome.runtime.onStartup.addListener(() => {
  void cleanUp().catch(() => undefined);
});

// The settings page tells the worker to rebuild the menu and the toolbar behaviour.
chrome.runtime.onMessage.addListener((message: unknown, sender) => {
  if (sender.id !== chrome.runtime.id) return false;
  const type = typeof message === "object" && message !== null ? (message as { type?: unknown }).type : undefined;
  // From the picker that this extension put in a tab: the dragged rectangle.
  if (type === REGION_MESSAGE) {
    void handlers.onRegionMessage(message, { tab: sender.tab, frameId: sender.frameId }).catch(() => undefined);
    return false;
  }
  // From the popup: it opened, or it stored content that Morph may never take.
  if (type === CLEAN_UP_MESSAGE) {
    void cleanUp().catch(() => undefined);
    return false;
  }
  // From the popup (an extension page, so no tab): an action on the tab it was opened on.
  if (type === "page-action" && sender.tab === undefined) {
    const { action, tab } = message as { action?: unknown; tab?: CaptureTab };
    const known = findAction(action);
    if (known !== undefined && typeof tab?.id === "number")
      void handlers.onPageAction(known.id, tab).catch(() => undefined);
    return false;
  }
  if (typeof message === "object" && message !== null && (message as { type?: unknown }).type === "settings-changed") {
    // The setting is read again and, when off, the list is cleared before the menu is rebuilt.
    void handlers
      .onSettingsChanged()
      .catch(() => undefined)
      .then(() => applyAll(true))
      .catch(() => undefined);
  }
  return false;
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  void handlers.onMenuClick(info, tab?.id, tab).catch(() => undefined);
});

// Keyboard shortcuts (manifest `commands`): a shortcut grants activeTab like a click does.
chrome.commands.onCommand.addListener((command, tab) => {
  const run = (target: chrome.tabs.Tab | undefined) => {
    void handlers.onCommand(command, target).catch(() => undefined);
  };
  if (tab !== undefined) {
    run(tab);
    return;
  }
  handlers.primeSettings();
  chrome.tabs.query({ active: true, lastFocusedWindow: true }, ([active]) => {
    run(active);
  });
});

chrome.action.onClicked.addListener((tab) => {
  void handlers.onActionClicked(tab.id).catch(() => undefined);
});

// Morph asks for its payload: `chrome.runtime.sendMessage(<this extension's id>, { v: 1, type: 'morph.take', id })`.
chrome.runtime.onMessageExternal.addListener((message: unknown, sender, sendResponse) => {
  // sender.origin is set by the browser. A page that is not Morph gets no answer.
  void handlers.onExternalMessage(message, sender.origin, sender.tab).then((response) => {
    if (response !== undefined) sendResponse(response);
  });
  return true;
});

// Omnibox: "m" then a space.
let omniboxTab: CaptureTab | undefined;
chrome.omnibox.onInputStarted.addListener(() => {
  void chrome.tabs
    .query({ active: true, currentWindow: true })
    .then(([active]) => {
      omniboxTab = active && { id: active.id, windowId: active.windowId };
    })
    .catch(() => undefined);
  void chrome.omnibox.setDefaultSuggestion({ description: describeEnter("", finder(), t) });
});
chrome.omnibox.onInputChanged.addListener((text, suggest) => {
  void chrome.omnibox.setDefaultSuggestion({ description: describeEnter(text, finder(), t) });
  void loadRecent()
    .catch(() => [])
    .then((recent) => {
      suggest(buildSuggestions(text, finder(), recent, TOOLS, t));
    });
});
chrome.omnibox.onInputEntered.addListener((text, disposition) => {
  // The omnibox event names no tab. The active tab was looked up when the person started typing (onInputStarted); if the
  // worker slept in between, the handler asks again.
  const tab = omniboxTab;
  omniboxTab = undefined;
  void handlers.onOmniboxEntered(text, disposition !== "currentTab", tab).catch(() => undefined);
});
chrome.omnibox.onInputCancelled.addListener(() => {
  omniboxTab = undefined;
});

// Development builds only (removed from the store build): lets a test drive the handlers without a native menu.
if (__DEV__) {
  Object.assign(globalThis, {
    morphTest: { ...handlers, store, applyAll, loadSettings, buildSuggestions, finder, TOOLS },
  });
}
