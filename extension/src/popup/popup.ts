import { t, translatePage } from "../i18n.ts";
import { openMorph, openUrl } from "../open.ts";
import {
  CAPTURE_TOOLS,
  loadRecent,
  loadSettings,
  normalizeSettings,
  rememberTool,
  saveSettings,
  type OpenIn,
} from "../settings.ts";
import { TOOLS, type Tool } from "../tools.ts";
import { popupView } from "./model.ts";

declare const __MORPH_ORIGIN__: string;

function el<T extends HTMLElement>(id: string, type: new () => T): T {
  const found = document.getElementById(id);
  if (!(found instanceof type)) throw new Error(`popup markup is missing #${id}`);
  return found;
}

const query = el("q", HTMLInputElement);
const list = el("list", HTMLUListElement);
const heading = el("heading", HTMLElement);
const empty = el("empty", HTMLElement);
const count = el("count", HTMLElement);

let recent: string[] = [];
let shown: Tool[] = [];
let active = 0;
let openIn: OpenIn = "panel";

translatePage();

function render(): void {
  const view = popupView(query.value, recent, TOOLS);
  shown = view.tools;
  active = Math.min(active, Math.max(shown.length - 1, 0));
  heading.textContent =
    view.heading === "results" ? "" : t(view.heading === "recent" ? "popupRecent" : "popupQuickStart");
  heading.hidden = view.heading === "results";
  list.replaceChildren(
    ...shown.map((tool, index) => {
      const item = document.createElement("li");
      item.id = `tool-${tool.id}`;
      item.setAttribute("role", "option");
      item.setAttribute("aria-selected", String(index === active));
      item.textContent = tool.name;
      item.addEventListener("click", () => {
        void open(tool, openIn);
      });
      return item;
    }),
  );
  const current = shown[active];
  if (current) query.setAttribute("aria-activedescendant", `tool-${current.id}`);
  else query.removeAttribute("aria-activedescendant");
  empty.hidden = shown.length > 0;
  count.textContent = view.heading === "results" ? t("popupResults", String(shown.length)) : "";
}

async function open(tool: Tool | undefined, where: OpenIn): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  // Inside the click: setOptions and open run before anything slow.
  const opened = openMorph(chrome, openUrl(__MORPH_ORIGIN__, undefined, tool?.id), where, tab?.id);
  if (tool) await rememberTool(tool.id).catch(() => undefined);
  await opened;
  window.close();
}

/** Takes the picture in the worker (the popup's click gave it activeTab for this tab), then closes the popup. */
function capture(mode: "visible" | "region"): void {
  void chrome.runtime
    .sendMessage({ type: "capture", mode })
    .catch(() => undefined)
    .then(() => {
      window.close();
    });
}
const captureTool = el("capture-tool", HTMLSelectElement);
captureTool.addEventListener("change", () => {
  void (async () => {
    const current = await loadSettings();
    const picked = CAPTURE_TOOLS.find((tool) => tool === captureTool.value) ?? "";
    await saveSettings(normalizeSettings({ ...current, captureTool: picked }));
    await chrome.runtime.sendMessage({ type: "settings-changed" }).catch(() => undefined);
  })();
});
document.querySelector("#capture-region")?.addEventListener("click", () => {
  capture("region");
});
document.querySelector("#capture-visible")?.addEventListener("click", () => {
  capture("visible");
});

query.addEventListener("input", () => {
  active = 0;
  render();
});
query.addEventListener("keydown", (event) => {
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    if (shown.length > 0) active = (active + (event.key === "ArrowDown" ? 1 : shown.length - 1)) % shown.length;
    render();
  } else if (event.key === "Enter") {
    const tool = shown[active];
    if (tool) void open(tool, openIn);
  }
});
document.querySelector("#panel")?.addEventListener("click", () => {
  void open(undefined, "panel");
});
document.querySelector("#tab")?.addEventListener("click", () => {
  void open(undefined, "tab");
});
document.querySelector("#settings")?.addEventListener("click", () => {
  void chrome.runtime.openOptionsPage();
});

void Promise.all([loadSettings(), loadRecent()]).then(([settings, recentIds]) => {
  openIn = settings.openIn;
  recent = recentIds;
  captureTool.value = settings.captureTool;
  if (settings.theme !== "system") document.documentElement.dataset.theme = settings.theme;
  render();
  query.focus();
});
