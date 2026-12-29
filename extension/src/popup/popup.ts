import { t, translatePage } from "../i18n.ts";
import type { ActionId } from "../actions.ts";
import { createFinder, jobAddress, rowContent, type Row } from "../finder.ts";
import { wasFailed } from "../failed-store.ts";
import { newId } from "../ids.ts";
import { openMorph, openUrl, showsHandover } from "../open.ts";
import { buildTextPayload, entered, type Stored } from "../payload.ts";
import {
  CAPTURE_TOOLS,
  loadRecent,
  loadSettings,
  normalizeSettings,
  rememberTool,
  saveSettings,
  type OpenIn,
} from "../settings.ts";
import { createPayloadStore } from "../store.ts";
import { TOOLS } from "../tools.ts";
import { UNITS_TOOL } from "../units.ts";
import { handOver } from "./hand-over.ts";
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
const captureButtons = [el("capture-region", HTMLButtonElement), el("capture-visible", HTMLButtonElement)];
/** The tab the popup was opened on, with the address cut to its origin (Morph is told the host name only). The actions work once it is known. */
let page: { id?: number | undefined; windowId: number; url?: string | undefined } | undefined;

let shown: Row[] = [];
const finder = createFinder(t);
const store = createPayloadStore();
let active = 0;
let openIn: OpenIn = "panel";

translatePage();

function render(): void {
  const view = popupView(query.value, recent, TOOLS, finder, /^https?:/.test(page?.url ?? ""));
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
        const tool = finder.toolOf(row);
        const where = document.createElement("span");
        where.className = "muted";
        where.textContent = tool === undefined ? t("omniboxOnPage") : finder.toolName(tool);
        item.append(where);
      }
      item.addEventListener("click", () => {
        choose(row);
      });
      return item;
    }),
  );
  // A hidden heading has no text; the number of results names the list then.
  list.setAttribute("aria-labelledby", view.heading === "results" ? "count" : "heading");
  list.children[active]?.scrollIntoView({ block: "nearest" });
  const current = shown[active];
  if (current) query.setAttribute("aria-activedescendant", `row-${rowContent(current)}`);
  else query.removeAttribute("aria-activedescendant");
  empty.hidden = shown.length > 0;
  count.textContent = view.heading === "results" ? t("popupResults", String(shown.length)) : "";
}

function choose(row: Row): void {
  if (row.kind === "action") pageAction(row.action.id);
  else if (row.kind === "answer") void openWith(entered(buildTextPayload(row.answer.handover, { tool: UNITS_TOOL })));
  else void open(row, openIn);
}

/** Opens Morph with content (an amount). */
async function openWith(stored: Stored): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  await handOver(stored, openIn, tab?.id, {
    store,
    newId,
    morphOrigin: __MORPH_ORIGIN__,
    open: (url, where, tabId) => openMorph(chrome, url, where, tabId),
    remember: rememberTool,
  });
  window.close();
}

async function open(row: Extract<Row, { kind: "job" | "tool" }> | undefined, where: OpenIn): Promise<void> {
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

void chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
  if (tab === undefined) return;
  const url = tab.url !== undefined && URL.canParse(tab.url) ? new URL(tab.url).origin : undefined;
  page = { id: tab.id, windowId: tab.windowId, url };
  for (const button of captureButtons) button.disabled = tab.id === undefined;
  // "QR code of this page" is offered from now on if it is a web page.
  render();
});

/** Runs in the worker (opening the popup gave it activeTab for this tab); then the popup closes. */
function pageAction(action: ActionId): void {
  if (page?.id === undefined) return;
  void chrome.runtime
    .sendMessage({ type: "page-action", action, tab: page })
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
  pageAction("capture-region");
});
document.querySelector("#capture-visible")?.addEventListener("click", () => {
  pageAction("capture-visible");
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
    if (row && !event.isComposing) choose(row);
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
