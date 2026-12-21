import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  loadRecent,
  loadSettings,
  normalizeSettings,
  pushRecent,
  rememberTool,
  saveSettings,
} from "../src/settings.ts";

describe("settings", () => {
  it("falls back to the defaults for anything unexpected", () => {
    expect(normalizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings({ openIn: "window", toolbar: 3, theme: "pink", entries: { a: "x", b: false } })).toEqual({
      ...DEFAULT_SETTINGS,
      entries: { b: false },
    });
  });
  it("saves and loads", async () => {
    expect(await loadSettings()).toEqual(DEFAULT_SETTINGS);
    await saveSettings({ openIn: "tab", toolbar: "popup", theme: "dark", entries: { "text-json": false } });
    expect(await loadSettings()).toEqual({
      openIn: "tab",
      toolbar: "popup",
      theme: "dark",
      entries: { "text-json": false },
    });
  });
});

describe("recent tools", () => {
  it("moves a tool to the front without duplicates, five at most", () => {
    expect(pushRecent(["a", "b", "c"], "b")).toEqual(["b", "a", "c"]);
    expect(pushRecent(["1", "2", "3", "4", "5"], "6")).toEqual(["6", "1", "2", "3", "4"]);
  });
  it("is stored as tool ids", async () => {
    await rememberTool("json");
    await rememberTool("hash");
    expect(await loadRecent()).toEqual(["hash", "json"]);
  });
});
