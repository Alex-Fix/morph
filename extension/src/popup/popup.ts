import { t, translatePage } from "../i18n.ts";
import type { ActionId } from "../actions.ts";
import { CLEAN_UP_MESSAGE } from "../clean-up.ts";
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
import { describeHeld, forTool, judgeFiles, judgeText, toolLabel, type Held } from "./paste.ts";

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
const capture = el("capture", HTMLElement);
const heldBox = el("held", HTMLElement);
const heldText = el("held-text", HTMLElement);
const problem = el("problem", HTMLElement);
const removeButton = el("held-remove", HTMLButtonElement);

let recent: string[] = [];
const captureButtons = [el("capture-region", HTMLButtonElement), el("capture-visible", HTMLButtonElement)];
/** The tab the popup was opened on, with the address cut to its origin (Morph is told the host name only). The actions work once it is known. */
let page: { id?: number | undefined; windowId: number; url?: string | undefined } | undefined;

/** A row of the list: a search result, or a tool for what was pasted. */
interface Item {
  id: string;
  label: string;
  /** The tool or the page, after the label. */
  where?: string;
  choose(): void;
}
let shown: Item[] = [];
/** Pasted content that waits for a tool, in memory only: typing, Remove and closing the popup forget it. */
let held: Held | undefined;
const finder = createFinder(t);
const store = createPayloadStore();
let active = 0;
/** Counts what was pasted or typed, to drop an image that is read too late. */
let pastes = 0;
/** An image is being read: Enter waits for its tools. */
let reading = false;
/** Content is on its way to Morph: nothing can be changed or opened a second time. */
let opening = false;
let openIn: OpenIn = "panel";

translatePage();
askCleanUp();

function rowItem(row: Row): Item {
  const item: Item = {
    id: rowContent(row),
    label: finder.label(row),
    choose: () => {
      choose(row);
    },
  };
  if (row.kind === "tool") return item;
  const tool = finder.toolOf(row);
  return { ...item, where: tool === undefined ? t("omniboxOnPage") : finder.toolName(tool) };
}

/** What the list shows, and its heading (none for search results). */
function content(): { items: Item[]; title: string } {
  if (held !== undefined) {
    const now = held;
    const items = now.tools.map((tool): Item => {
      const choose = () => void openWith(forTool(now, tool));
      return { id: `held-${tool}`, label: toolLabel(now, tool, finder), choose };
    });
    return { items, title: t("popupHeldHeading") };
  }
  const view = popupView(query.value, recent, TOOLS, finder, /^https?:/.test(page?.url ?? ""));
  const titles = { results: "", recent: t("popupRecent"), quickStart: t("popupQuickStart") };
  return { items: view.rows.map(rowItem), title: titles[view.heading] };
}

function render(): void {
  const { items, title } = content();
  shown = items;
  active = Math.min(active, Math.max(shown.length - 1, 0));
  heading.textContent = title;
  heading.hidden = title === "";
  const pasted = held === undefined ? "" : describeHeld(held, t, chrome.i18n.getUILanguage());
  heldBox.hidden = pasted === "";
  heldText.textContent = pasted;
  // The list for pasted content needs the room, and a screenshot is something else.
  capture.hidden = pasted !== "";
  list.replaceChildren(
    ...shown.map((row, index) => {
      const item = document.createElement("li");
      item.id = `row-${row.id}`;
      item.setAttribute("role", "option");
      item.setAttribute("aria-selected", String(index === active));
      item.append(row.label);
      if (row.where !== undefined) {
        const where = document.createElement("span");
        where.className = "muted";
        where.textContent = row.where;
        item.append(where);
      }
      item.addEventListener("click", () => {
        row.choose();
      });
      return item;
    }),
  );
  // A hidden heading has no text; the number of results names the list then.
  list.setAttribute("aria-labelledby", title === "" ? "count" : "heading");
  list.children[active]?.scrollIntoView({ block: "nearest" });
  const current = shown[active];
  if (current) query.setAttribute("aria-activedescendant", `row-${current.id}`);
  else query.removeAttribute("aria-activedescendant");
  empty.hidden = shown.length > 0;
  const results = t("popupResults", String(shown.length));
  count.textContent = pasted === "" ? (title === "" ? results : "") : `${pasted}. ${results}`;
}

function choose(row: Row): void {
  if (row.kind === "action") pageAction(row.action.id);
  else if (row.kind === "answer") void openWith(entered(buildTextPayload(row.answer.handover, { tool: UNITS_TOOL })));
  else void open(row, openIn);
}

function setOpening(now: boolean): void {
  opening = now;
  // Read-only, not disabled: the focus stays.
  query.readOnly = now;
  removeButton.disabled = now;
}

/** Asks the worker to delete what has expired, and to do it again when the rest has. Holds no content. */
function askCleanUp(): void {
  void chrome.runtime.sendMessage({ type: CLEAN_UP_MESSAGE }).catch(() => undefined);
}

/** Opens Morph with content: an amount, or what was pasted. */
async function openWith(stored: Stored): Promise<void> {
  if (opening) return;
  setOpening(true);
  // An image that is still being read comes too late.
  pastes++;
  reading = false;
  problem.textContent = "";
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    await handOver(stored, openIn, tab?.id, {
      store,
      newId,
      morphOrigin: __MORPH_ORIGIN__,
      open: (url, where, tabId) => openMorph(chrome, url, where, tabId),
      stored: askCleanUp,
      remember: rememberTool,
    });
    window.close();
  } catch {
    problem.textContent = t("popupOpenFailed");
  } finally {
    setOpening(false);
  }
}

/** Holds pasted content, or nothing. What was pasted or complained about before goes. */
function hold(next: Held | undefined): void {
  pastes++;
  reading = false;
  held = next;
  active = 0;
  problem.textContent = "";
  render();
}

/** The browser gives the content with this event, so no permission is needed and nothing is read before a paste. */
async function onPaste(event: ClipboardEvent): Promise<void> {
  if (opening) {
    event.preventDefault();
    return;
  }
  const text = event.clipboardData?.getData("text/plain") ?? "";
  const files = [...(event.clipboardData?.files ?? [])];
  const judged = judgeText(text, files);
  if (judged?.do === "nothing") return;
  if (judged?.do === "type") {
    // In the box it goes where the cursor is.
    if (event.target === query) return;
    event.preventDefault();
    query.value = judged.text;
    hold(undefined);
    query.focus();
    return;
  }
  event.preventDefault();
  query.focus();
  problem.textContent = "";
  const mine = ++pastes;
  reading = true;
  const pasted = judged ?? (await judgeFiles(files));
  // Something newer was typed, pasted or opened while the image was read.
  if (mine !== pastes) return;
  reading = false;
  if (pasted.do === "hold") {
    query.value = "";
    hold(pasted.held);
  } else if (pasted.do === "problem") {
    // What was there before stays.
    problem.textContent = t(pasted.message);
  }
}

async function open(row: Extract<Row, { kind: "job" | "tool" }> | undefined, where: OpenIn): Promise<void> {
  if (opening) return;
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
  hold(undefined);
});
document.addEventListener("paste", (event) => {
  void onPaste(event);
});
removeButton.addEventListener("click", () => {
  hold(undefined);
  query.focus();
});
query.addEventListener("keydown", (event) => {
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    if (shown.length > 0) active = (active + (event.key === "ArrowDown" ? 1 : shown.length - 1)) % shown.length;
    render();
  } else if (event.key === "Enter") {
    const row = shown[active];
    // Not the Enter that confirms text of an input method.
    if (row && !event.isComposing && !reading) row.choose();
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
