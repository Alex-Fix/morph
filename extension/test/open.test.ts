import { describe, expect, it, vi } from "vitest";
import { openMorph, resetPanel, type OpenApi } from "../src/open.ts";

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
