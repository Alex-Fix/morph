// The page that opens once after the first install (src/install.ts). It stores and sends nothing.
import { t, translatePage } from "../i18n.ts";
import { keysElement, loadShortcuts, openShortcutSettings } from "../shortcuts.ts";

declare const __MORPH_ORIGIN__: string;

function $(selector: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(selector);
  if (!el) throw new Error(`missing ${selector}`);
  return el;
}

function element(tag: "b" | "kbd", text: string): HTMLElement {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}

/** Stands for the placeholder while the message is cut in two around it. */
const MARK = "\uE000";
/** The message with an element in the place of its placeholder. */
function around(message: string, el: HTMLElement): (string | HTMLElement)[] {
  const [before = "", after = ""] = message.split(MARK);
  return [before, el, after];
}

async function showShortcuts(): Promise<void> {
  const rows = (await loadShortcuts()).flatMap((shortcut) => {
    const keys = document.createElement("dt");
    keys.append(keysElement(shortcut));
    const what = document.createElement("dd");
    what.textContent = shortcut.description;
    return [keys, what];
  });
  $("#keys").replaceChildren(...rows);
}

/** The tip goes away once the button is pinned. It stays when the browser cannot tell. */
async function showPinTip(): Promise<void> {
  let pinned = false;
  try {
    pinned = (await chrome.action.getUserSettings()).isOnToolbar;
  } catch {
    // unknown: the tip stays
  }
  $("#pin").hidden = pinned;
}

function refresh(): void {
  void showShortcuts();
  void showPinTip();
}

translatePage();
document.title = t("welcomeTitle");
$("#menu-text").append(...around(t("welcomeMenuText", MARK), element("b", "Morph")));
$("#address-text").append(
  ...around(t("welcomeAddressText", MARK), element("kbd", "m")),
  " ",
  element("kbd", t("welcomeExampleJob")),
  ", ",
  element("kbd", t("welcomeExampleUnits")),
  ". ",
  t("welcomeAddressSecrets"),
);
$("#shortcuts").addEventListener("click", openShortcutSettings);
$("#open").addEventListener("click", () => {
  void chrome.tabs.create({ url: `${__MORPH_ORIGIN__}/` });
});
$("#settings").addEventListener("click", () => {
  void chrome.runtime.openOptionsPage();
});
// Shortcuts and the pin are changed in the browser's own pages and menus: look again when the person comes back.
window.addEventListener("focus", refresh);
// Chrome 130 and later report the pin at once.
const onPinChanged = chrome.action.onUserSettingsChanged as typeof chrome.action.onUserSettingsChanged | undefined;
onPinChanged?.addListener(() => void showPinTip());
refresh();
