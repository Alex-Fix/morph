import { t, translatePage } from "../i18n.ts";
import { MENU_ENTRIES, type MenuEntry } from "../menus.ts";
import { OPTIONAL_HOST_PERMISSIONS } from "../permissions.ts";
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type Settings } from "../settings.ts";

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

const RADIOS = ["openIn", "toolbar", "theme", "captureTool"] as const;

/** Shows the stored settings in the controls. */
function sync(): void {
  for (const name of RADIOS)
    for (const input of document.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`))
      input.checked = input.value === settings[name];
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
  $("#reset").addEventListener("click", () => {
    settings = DEFAULT_SETTINGS;
    sync();
    void save();
  });
  await showImagePermission();
}

void main();
