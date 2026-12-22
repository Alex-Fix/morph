// The service worker: registers the listeners and builds the real browser dependencies for handlers.ts.
import { createApplier } from "../apply.ts";
import { createHandlers, type Deps } from "../handlers.ts";
import { fetchBytes, pageReadImage, type ImageReaders, type ReadResult } from "../image-read.ts";
import { newId } from "../ids.ts";
import { buildSuggestions, escapeXml } from "../omnibox.ts";
import { LOCAL_ORIGIN } from "../origins.ts";
import { openMorph, resetPanel } from "../open.ts";
import { base64Decode } from "../payload.ts";
import { MAX_IMAGE_BYTES } from "../protocol.ts";
import { loadRecent, loadSettings, rememberTool, type Settings } from "../settings.ts";
import { createPayloadStore } from "../store.ts";
import { TOOLS } from "../tools.ts";
import { t } from "../i18n.ts";

// Replaced by esbuild (build.mjs): the development build accepts a local Morph and carries the test hook below.
declare const __DEV__: boolean;
declare const __MORPH_ORIGIN__: string;

const store = createPayloadStore();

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
  store,
  loadSettings,
  readers,
  open: (url, openIn, tabId) => openMorph(chrome, url, openIn, tabId),
  resetPanel: (tabId) => resetPanel(chrome, __MORPH_ORIGIN__, tabId),
  remember: rememberTool,
  newId,
};
const handlers = createHandlers(deps);

/** The toolbar button opens Morph (no popup), or the popup when the settings say so. Set at every start. */
async function applyToolbar(settings: Settings): Promise<void> {
  await chrome.action.setPopup({ popup: settings.toolbar === "popup" ? "popup.html" : "" });
  // The panel's default page is Morph's home; a menu click sets a per-tab page with the one-time id.
  await chrome.sidePanel.setOptions({ path: `${__MORPH_ORIGIN__}/`, enabled: true }).catch(() => undefined);
}

const applier = createApplier({
  loadSettings,
  removeAllMenus: () => chrome.contextMenus.removeAll(),
  createMenu: (item) =>
    new Promise((resolve) => {
      chrome.contextMenus.create(item, () => {
        // Reading lastError marks it as handled, so the console stays clean.
        resolve(chrome.runtime.lastError?.message);
      });
    }),
  applyToolbar,
  title: (key) => t(key),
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
 * Expired payloads are deleted, and the side panel of each goes back to Morph's home (its one-time id is dead). A
 * worker that went to sleep cannot run the timer from handoff(), so this runs whenever the worker wakes. Only expired
 * rows are touched, so a click that woke the worker is not disturbed.
 */
async function cleanUp(): Promise<void> {
  await store.sweep((stored) => {
    if (stored.panelTabId !== undefined) void resetPanel(chrome, __MORPH_ORIGIN__, stored.panelTabId);
  });
}

// Every worker start loads the settings, sweeps expired payloads and re-applies the toolbar setting (setPopup is not
// kept across restarts). The queue in applyAll keeps this from interleaving with onInstalled's menu rebuild.
void refreshSettings().catch(() => undefined);
void cleanUp().catch(() => undefined);
void applyAll(false).catch(() => undefined);

chrome.runtime.onInstalled.addListener(() => {
  void applyAll(true).catch(() => undefined);
  void cleanUp().catch(() => undefined);
});
chrome.runtime.onStartup.addListener(() => {
  void cleanUp().catch(() => undefined);
});

// The settings page tells the worker to rebuild the menu and the toolbar behaviour.
chrome.runtime.onMessage.addListener((message: unknown, sender) => {
  if (sender.id !== chrome.runtime.id) return false;
  if (typeof message === "object" && message !== null && (message as { type?: unknown }).type === "settings-changed") {
    void refreshSettings().catch(() => undefined);
    void applyAll(true).catch(() => undefined);
  }
  return false;
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  void handlers.onMenuClick(info, tab?.id);
});

chrome.action.onClicked.addListener((tab) => {
  void handlers.onActionClicked(tab.id);
});

// Morph asks for its payload: `chrome.runtime.sendMessage(<this extension's id>, { v: 1, type: 'morph.take', id })`.
chrome.runtime.onMessageExternal.addListener((message: unknown, sender, sendResponse) => {
  // sender.origin is set by the browser. A page that is not Morph gets no answer.
  void handlers.onExternalMessage(message, sender.origin).then((response) => {
    if (response !== undefined) sendResponse(response);
  });
  return true;
});

// Omnibox: "m" then a space.
let omniboxTabId: number | undefined;
chrome.omnibox.onInputStarted.addListener(() => {
  void chrome.tabs
    .query({ active: true, currentWindow: true })
    .then(([active]) => {
      omniboxTabId = active?.id;
    })
    .catch(() => undefined);
  void chrome.omnibox.setDefaultSuggestion({ description: escapeXml(t("omniboxHint")) });
});
chrome.omnibox.onInputChanged.addListener((text, suggest) => {
  const input = text.trim();
  void chrome.omnibox.setDefaultSuggestion({
    description: input === "" ? escapeXml(t("omniboxHint")) : t("omniboxSearch", `<match>${escapeXml(input)}</match>`),
  });
  void loadRecent()
    .catch(() => [])
    .then((recent) => {
      suggest(buildSuggestions(text, TOOLS, recent, (key) => t(key)));
    });
});
chrome.omnibox.onInputEntered.addListener((text, disposition) => {
  // The omnibox event names no tab. The active tab was looked up when the person started typing (onInputStarted), so
  // Enter can call sidePanel.open in the same turn. Only if that did not happen (a late answer, a restart in between)
  // the lookup is awaited here, and the panel may then be refused for lack of a gesture: openMorph falls back to a tab.
  const cached = omniboxTabId;
  omniboxTabId = undefined;
  const newTab = disposition !== "currentTab";
  if (cached !== undefined) {
    void handlers.onOmniboxEntered(text, newTab, cached);
    return;
  }
  void (async () => {
    const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
    await handlers.onOmniboxEntered(text, newTab, active?.id);
  })();
});
chrome.omnibox.onInputCancelled.addListener(() => {
  omniboxTabId = undefined;
});

// Development builds only (removed from the store build): lets a test drive the handlers without a native menu.
if (__DEV__) {
  Object.assign(globalThis, { morphTest: { ...handlers, store, applyAll, loadSettings, buildSuggestions, TOOLS } });
}
