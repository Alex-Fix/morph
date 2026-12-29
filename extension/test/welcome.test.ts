// @vitest-environment jsdom
// The welcome page, run in jsdom with a stand-in for the browser.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { message } from "./helpers.ts";

const LANGUAGES = ["en", "de", "es", "fr", "it", "pl", "pt", "tr", "uk"];
const html = readFileSync(`${import.meta.dirname}/../src/welcome/welcome.html`, "utf8").replace(
  /<script.*?<\/script>/,
  "",
);

const COMMANDS = [
  { name: "_execute_action", description: "", shortcut: "" },
  { name: "a-new-one", description: "New", shortcut: "" },
  { name: "capture-region", description: "Region", shortcut: "" },
  { name: "capture-visible", description: "Visible", shortcut: "Alt+Shift+V" },
  { name: "open-home", description: "Home", shortcut: "Ctrl+Shift+9" },
  { name: "open-selection", description: "Selection", shortcut: "Alt+M" },
];

async function open(getUserSettings: () => Promise<{ isOnToolbar?: boolean }>, lang = "en") {
  document.documentElement.innerHTML = html;
  const create = vi.fn(() => Promise.resolve());
  const openOptionsPage = vi.fn(() => Promise.resolve());
  const commands = COMMANDS.map((command) => ({ ...command }));
  const text = message(lang);
  vi.stubGlobal("__MORPH_ORIGIN__", "https://morph.test");
  vi.stubGlobal("chrome", {
    i18n: {
      getMessage: (key: string, value?: string) => text(key).replace(/\$[A-Z]+\$/g, () => value ?? ""),
      getUILanguage: () => lang,
    },
    commands: { getAll: () => Promise.resolve(commands) },
    action: { getUserSettings },
    tabs: { create },
    runtime: { openOptionsPage },
  });
  vi.resetModules();
  await import("../src/welcome/welcome.ts");
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
  await settle();
  const el = (selector: string) => {
    const found = document.querySelector<HTMLElement>(selector);
    if (!found) throw new Error(`missing ${selector}`);
    return found;
  };
  const focus = async () => {
    window.dispatchEvent(new Event("focus"));
    await settle();
  };
  return { el, focus, commands, create, openOptionsPage };
}

const notPinned = () => Promise.resolve({ isOnToolbar: false });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("welcome page (#317)", () => {
  it("shows the browser's own shortcuts in the manifest's order, unknown ones last, with Not set where there is none", async () => {
    const { el, focus, commands } = await open(notPinned);
    const rows = () =>
      [...document.querySelectorAll("dt")].map((dt) => [
        dt.firstElementChild?.tagName,
        dt.textContent,
        dt.nextElementSibling?.textContent,
      ]);
    expect(rows()).toEqual([
      ["KBD", "Alt+M", "Selection"],
      ["KBD", "Ctrl+Shift+9", "Home"],
      ["SPAN", "Not set", "Region"],
      ["KBD", "Alt+Shift+V", "Visible"],
      ["SPAN", "Not set", "New"],
    ]);
    for (const command of commands) command.shortcut = "Alt+1";
    await focus();
    expect(rows().map(([, keys]) => keys)).toEqual(Array(5).fill("Alt+1"));
    expect(el("#keys").children).toHaveLength(10);
  });

  it("shows the pin tip until the button is pinned, and when the browser cannot tell", async () => {
    let isOnToolbar = false;
    const page = await open(() => Promise.resolve({ isOnToolbar }));
    expect(page.el("#pin").hidden).toBe(false);
    isOnToolbar = true;
    await page.focus();
    expect(page.el("#pin").hidden).toBe(true);
    expect((await open(() => Promise.reject(new Error("unknown")))).el("#pin").hidden).toBe(false);
  });

  it("opens the shortcut page, Morph and the settings from its buttons", async () => {
    const { el, create, openOptionsPage } = await open(notPinned);
    el("#shortcuts").click();
    el("#open").click();
    expect(create.mock.calls).toEqual([[{ url: "chrome://extensions/shortcuts" }], [{ url: "https://morph.test/" }]]);
    el("#settings").click();
    expect(openOptionsPage).toHaveBeenCalledOnce();
  });

  it.each(LANGUAGES)("%s: every text is there, with Morph and the keyword in place", async (lang) => {
    const { el } = await open(notPinned, lang);
    expect(document.documentElement.lang).toBe(lang);
    for (const node of document.querySelectorAll("[data-i18n]")) expect(node.textContent).not.toBe("");
    expect(el("#menu-text b").textContent).toBe("Morph");
    expect(el("#address-text kbd").textContent).toBe("m");
    expect(document.body.textContent).not.toMatch(/[$\uE000]/);
  });
});
