import { t, translatePage } from "../i18n.ts";
import { MENU_ENTRIES, type MenuEntry } from "../menus.ts";
import { OPTIONAL_HOST_PERMISSIONS } from "../permissions.ts";
import {
  DEFAULT_SETTINGS,
  clearLastTools,
  clearSynced,
  loadSettings,
  saveSettings,
  type Settings,
} from "../settings.ts";

declare const __MORPH_ORIGIN__: string;

let settings: Settings = DEFAULT_SETTINGS;
const origins = [...OPTIONAL_HOST_PERMISSIONS];

function $(selector: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(selector);
  if (!el) throw new Error(`missing ${selector}`);
  return el;
}

let savedTimer: ReturnType<typeof setTimeout> | undefined;
async function save(): Promise<void> {
  await saveSettings(settings);
  // The worker rebuilds the menu and the toolbar behaviour.
  await chrome.runtime.sendMessage({ type: "settings-changed" }).catch(() => undefined);
  applyTheme();
  const saved = $("#saved");
  saved.textContent = t("optionsSaved");
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => {
    saved.textContent = "";
  }, 2000);
}

function applyTheme(): void {
  if (settings.theme === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = settings.theme;
}

function entryRow(entry: MenuEntry): HTMLElement {
  const label = document.createElement("label");
  label.className = "entry";
  const input = document.createElement("input");
  input.type = "checkbox";
  input.dataset.entry = entry.id;
  input.checked = entry.always === true || settings.entries[entry.id] !== false;
  input.disabled = entry.always === true;
  input.addEventListener("change", () => {
    settings = { ...settings, entries: { ...settings.entries, [entry.id]: input.checked } };
    void save();
  });
  const text = document.createElement("span");
  text.textContent = t(entry.title);
  label.append(input, text);
  return label;
}

function syncBox(): HTMLInputElement {
  const box = $("#sync-tools");
  if (!(box instanceof HTMLInputElement)) throw new Error("#sync-tools is not an input");
  return box;
}

const RADIOS = ["openIn", "toolbar", "theme", "captureTool"] as const;

/** Shows the stored settings in the controls. */
function sync(): void {
  for (const name of RADIOS)
    for (const input of document.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`))
      input.checked = input.value === settings[name];
  syncBox().checked = settings.syncTools;
  for (const input of document.querySelectorAll<HTMLInputElement>("input[data-entry]"))
    input.checked = input.disabled || settings.entries[input.dataset.entry ?? ""] !== false;
}

function bindRadios(name: (typeof RADIOS)[number]): void {
  for (const input of document.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`)) {
    input.addEventListener("change", () => {
      if (!input.checked) return;
      settings = { ...settings, [name]: input.value };
      void save();
    });
  }
}

/** The shortcuts with their current keys (empty when the person or a conflict left one unassigned). */
async function showShortcuts(): Promise<void> {
  const list = $("#keys");
  const commands = await chrome.commands.getAll().catch(() => []);
  list.replaceChildren(
    ...commands
      .filter((command) => command.name !== undefined && command.name !== "_execute_action")
      .map((command) => {
        const item = document.createElement("li");
        const name = document.createElement("span");
        name.textContent = command.description ?? command.name ?? "";
        const assigned = command.shortcut !== undefined && command.shortcut !== "";
        // Same pill for both; only a real key is a <kbd>.
        const keys = document.createElement(assigned ? "kbd" : "span");
        keys.className = "pill";
        keys.textContent = assigned ? (command.shortcut ?? "") : t("optionsKeysUnset");
        if (!assigned) keys.classList.add("unset");
        item.append(name, keys);
        return item;
      }),
  );
}

async function showImagePermission(): Promise<void> {
  const allowed = await chrome.permissions.contains({ origins });
  $("#images-state").textContent = t(allowed ? "optionsImagesOn" : "optionsImagesOff");
  $("#allow-images").hidden = allowed;
  $("#stop-images").hidden = !allowed;
}

function render(): void {
  for (const entry of MENU_ENTRIES) $(`#menu-${entry.kind}`).append(entryRow(entry));
  for (const name of RADIOS) bindRadios(name);
  sync();
}

async function main(): Promise<void> {
  translatePage();
  document.title = t("optionsTitle");
  const privacy = document.querySelector<HTMLAnchorElement>("#privacy");
  if (privacy) privacy.href = `${__MORPH_ORIGIN__}/privacy`;
  settings = await loadSettings();
  applyTheme();
  render();

  // The permission is requested only here, from a click, and only for reading the image the user picked.
  $("#allow-images").addEventListener("click", () => {
    void chrome.permissions.request({ origins }).then(showImagePermission);
  });
  $("#stop-images").addEventListener("click", () => {
    void chrome.permissions.remove({ origins }).then(showImagePermission);
  });
  // chrome:// pages cannot be linked to; an extension page may open this one.
  $("#shortcuts").addEventListener("click", () => {
    void chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
  });
  // Turning it off also forgets what Morph sent; the worker then rebuilds the menu without those entries.
  syncBox().addEventListener("change", (event) => {
    const on = (event.target as HTMLInputElement).checked;
    settings = { ...settings, syncTools: on };
    $("#sync-status").textContent = on ? "" : t("optionsSyncCleared");
    void (on ? Promise.resolve() : clearSynced().catch(() => undefined)).then(save);
  });
  $("#sync-clear").addEventListener("click", () => {
    $("#sync-status").textContent = t("optionsSyncCleared");
    void clearSynced()
      .catch(() => undefined)
      .then(save);
  });
  $("#reset").addEventListener("click", () => {
    settings = DEFAULT_SETTINGS;
    $("#sync-status").textContent = "";
    sync();
    // The tool names remembered per kind of content and the ids Morph sent (never content) go with the settings. They
    // are cleared first, so the menu the worker rebuilds after the save is the default one.
    void Promise.all([clearLastTools(), clearSynced()])
      .catch(() => undefined)
      .then(save);
  });
  // Shortcuts are changed on the browser's page; show the new keys when the person comes back.
  window.addEventListener("focus", () => void showShortcuts());
  await Promise.all([showImagePermission(), showShortcuts()]);
}

void main();
