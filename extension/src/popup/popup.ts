import { t, translatePage } from "../i18n.ts";
import { createFinder, jobAddress, rowContent, type Row } from "../finder.ts";
import { wasFailed } from "../failed-store.ts";
import { openMorph, openUrl, showsHandover } from "../open.ts";
import {
  CAPTURE_TOOLS,
  loadRecent,
  loadSettings,
  normalizeSettings,
  rememberTool,
  saveSettings,
  type OpenIn,
} from "../settings.ts";
import { TOOLS } from "../tools.ts";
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
let shown: Row[] = [];
const finder = createFinder();
let active = 0;
let openIn: OpenIn = "panel";

translatePage();

function render(): void {
  const view = popupView(query.value, recent, TOOLS, finder);
  shown = view.rows;
  active = Math.min(active, Math.max(shown.length - 1, 0));
  heading.textContent =
    view.heading === "results" ? "" : t(view.heading === "recent" ? "popupRecent" : "popupQuickStart");
  heading.hidden = view.heading === "results";
  list.replaceChildren(
    ...shown.map((row, index) => {
      const item = document.createElement("li");
      item.id = `row-${rowContent(row)}`;
      item.setAttribute("role", "option");
      item.setAttribute("aria-selected", String(index === active));
      item.append(finder.label(row));
      if (row.kind !== "tool") {
        const where = document.createElement("span");
        where.className = "muted";
        where.textContent = finder.toolName(row.job.tool);
        item.append(where);
      }
      item.addEventListener("click", () => {
        void open(row, openIn);
      });
      return item;
    }),
  );
  const current = shown[active];
  if (current) query.setAttribute("aria-activedescendant", `row-${rowContent(current)}`);
  else query.removeAttribute("aria-activedescendant");
  empty.hidden = shown.length > 0;
  count.textContent = view.heading === "results" ? t("popupResults", String(shown.length)) : "";
}

async function open(row: Row | undefined, where: OpenIn): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  // "Open side panel" with the panel already open on handed-over content: it keeps that content. (In a page like this
  // one a click counts for some seconds, so these two answers can be waited for; nothing slow comes before the open.)
  const keep = row === undefined && tab?.id !== undefined && (await showsHandover(chrome, tab.id, wasFailed));
  const tool = row?.kind === "job" ? row.job.tool : row?.tool.id;
  const url = row?.kind === "job" ? jobAddress(__MORPH_ORIGIN__, row.job) : openUrl(__MORPH_ORIGIN__, undefined, tool);
  const opened = openMorph(chrome, url, where, tab?.id, keep);
  if (tool !== undefined) await rememberTool(tool).catch(() => undefined);
  await opened;
  window.close();
}

const captureButtons = [el("capture-region", HTMLButtonElement), el("capture-visible", HTMLButtonElement)];
/** The tab the popup was opened on, with the address cut to its origin (Morph is told the host name only). The capture buttons work once it is known. */
let page: { id?: number | undefined; windowId: number; url?: string | undefined } | undefined;
void chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
  if (tab === undefined) return;
  const url = tab.url !== undefined && URL.canParse(tab.url) ? new URL(tab.url).origin : undefined;
  page = { id: tab.id, windowId: tab.windowId, url };
  for (const button of captureButtons) button.disabled = tab.id === undefined;
});

/** Takes the picture in the worker (the popup's click gave it activeTab for this tab), then closes the popup. */
function capture(mode: "visible" | "region"): void {
  void chrome.runtime
    .sendMessage({ type: "capture", mode, tab: page })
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
    const row = shown[active];
    // Not the Enter that confirms text of an input method.
    if (row && !event.isComposing) void open(row, openIn);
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
