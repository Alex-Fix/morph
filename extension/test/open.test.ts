import { describe, expect, it, vi } from "vitest";
import { openMorph, openMorphLater, resetPanel, type OpenApi } from "../src/open.ts";

function api(over: { setOptions?: () => Promise<void>; open?: () => Promise<void> } = {}) {
  const calls: string[] = [];
  const impl = {
    sidePanel: {
      setOptions: vi.fn((options: unknown) => {
        options satisfies unknown;
        calls.push("setOptions");
        return over.setOptions?.() ?? Promise.resolve();
      }),
      open: vi.fn((options: unknown) => {
        options satisfies unknown;
        calls.push("open");
        return over.open?.() ?? Promise.resolve();
      }),
    },
    tabs: { create: vi.fn((options: unknown) => Promise.resolve(options)) },
  };
  return { impl: impl as unknown as OpenApi, mocks: impl, calls };
}

describe("openMorph", () => {
  it("sets the tab's panel page and opens it, both before anything is awaited", async () => {
    const { impl, mocks, calls } = api();
    const result = openMorph(impl, "https://m.test/open#x=1", "panel", 4);
    // Synchronous part of the call: both are already issued.
    expect(calls).toEqual(["setOptions", "open"]);
    expect(await result).toBe("panel");
    expect(mocks.sidePanel.setOptions).toHaveBeenCalledWith({
      tabId: 4,
      path: "https://m.test/open#x=1",
      enabled: true,
    });
    expect(mocks.sidePanel.open).toHaveBeenCalledWith({ tabId: 4 });
    expect(mocks.tabs.create).not.toHaveBeenCalled();
  });

  it("falls back to a tab when setOptions is rejected", async () => {
    const { impl, mocks } = api({ setOptions: () => Promise.reject(new Error("no")) });
    expect(await openMorph(impl, "https://m.test/", "panel", 4)).toBe("tab");
    expect(mocks.tabs.create).toHaveBeenCalledWith({ url: "https://m.test/" });
  });

  it("falls back to a tab when open is rejected (no gesture)", async () => {
    const { impl, mocks } = api({
      open: () => Promise.reject(new Error("may only be called in response to a user gesture")),
    });
    expect(await openMorph(impl, "https://m.test/", "panel", 4)).toBe("tab");
    expect(mocks.tabs.create).toHaveBeenCalledTimes(1);
  });

  it("falls back to a tab when open throws at once", async () => {
    const { impl, mocks } = api();
    mocks.sidePanel.open.mockImplementation(() => {
      throw new Error("unsupported");
    });
    expect(await openMorph(impl, "https://m.test/", "panel", 4)).toBe("tab");
  });

  it("opens a tab for the tab setting or without a tab id", async () => {
    const a = api();
    expect(await openMorph(a.impl, "https://m.test/", "tab", 4)).toBe("tab");
    expect(await openMorph(a.impl, "https://m.test/", "panel", undefined)).toBe("tab");
    expect(a.mocks.sidePanel.open).not.toHaveBeenCalled();
  });
});

describe("resetPanel", () => {
  it("points the tab's panel back at Morph's home", async () => {
    const { impl, mocks } = api();
    await resetPanel(impl, "https://m.test", 9);
    expect(mocks.sidePanel.setOptions).toHaveBeenCalledWith({ tabId: 9, path: "https://m.test/", enabled: true });
  });
  it("ignores a closed tab", async () => {
    const { impl } = api({ setOptions: () => Promise.reject(new Error("No tab with id")) });
    await expect(resetPanel(impl, "https://m.test", 9)).resolves.toBeUndefined();
  });
});

describe("openMorphLater", () => {
  it("calls sidePanel.open in the same turn, before the address is known", async () => {
    const { impl, mocks, calls } = api();
    let resolve: (url: string) => void = () => undefined;
    const address = new Promise<string>((r) => (resolve = r));
    const result = openMorphLater(impl, address, "panel", 4);
    expect(calls).toEqual(["open"]);
    resolve("https://m.test/open#x=1");
    expect(await result).toBe("panel");
    expect(calls).toEqual(["open", "setOptions"]);
    expect(mocks.sidePanel.setOptions).toHaveBeenCalledWith({
      tabId: 4,
      path: "https://m.test/open#x=1",
      enabled: true,
    });
  });

  it("falls back to a tab with the address when the panel is refused", async () => {
    const { impl, mocks } = api({ open: () => Promise.reject(new Error("no user gesture")) });
    expect(await openMorphLater(impl, Promise.resolve("https://m.test/"), "panel", 4)).toBe("tab");
    expect(mocks.tabs.create).toHaveBeenCalledWith({ url: "https://m.test/" });
  });

  it("opens a tab, never the panel, when the setting is tab or there is no tab id", async () => {
    const { impl, mocks } = api();
    expect(await openMorphLater(impl, Promise.resolve("https://m.test/a"), "tab", 4)).toBe("tab");
    expect(await openMorphLater(impl, Promise.resolve("https://m.test/b"), "panel", undefined)).toBe("tab");
    expect(mocks.sidePanel.open).not.toHaveBeenCalled();
  });
});

describe("openMorphLater, a failing setOptions", () => {
  it("does not open a second window when the panel did open", async () => {
    const { impl, mocks } = api({ setOptions: () => Promise.reject(new Error("no")) });
    expect(await openMorphLater(impl, Promise.resolve("https://m.test/x"), "panel", 4)).toBe("panel");
    expect(mocks.tabs.create).not.toHaveBeenCalled();
  });
  it("falls back to a tab when open throws at once", async () => {
    const { impl, mocks } = api();
    mocks.sidePanel.open.mockImplementation(() => {
      throw new Error("unsupported");
    });
    expect(await openMorphLater(impl, Promise.resolve("https://m.test/y"), "panel", 4)).toBe("tab");
    expect(mocks.tabs.create).toHaveBeenCalledWith({ url: "https://m.test/y" });
  });
});
