import { describe, expect, it, vi } from "vitest";
import {
  handoverId,
  openMorph,
  openMorphLater,
  panelUrl,
  resetHandover,
  resetPanel,
  type OpenApi,
} from "../src/open.ts";

function api(
  over: { setOptions?: () => Promise<void>; open?: () => Promise<void>; path?: string; closing?: boolean } = {},
) {
  const calls: string[] = [];
  const impl = {
    sidePanel: {
      ...(over.closing === false ? {} : { onClosed: {} }),
      getOptions: vi.fn(() => Promise.resolve({ path: over.path ?? "https://m.test/" })),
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
      path: "https://m.test/open?#x=1",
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
    // The tab gets the id, so the panel's address must not keep it.
    expect(mocks.sidePanel.setOptions).toHaveBeenLastCalledWith({ tabId: 4, path: "https://m.test/", enabled: true });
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
      path: "https://m.test/open?#x=1",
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

describe("an open panel", () => {
  const used = "https://m.test/open?#x=1";

  it("loads a second hand-over: the address differs from /open in more than the fragment", () => {
    expect(panelUrl("https://m.test/open#x=1&tool=json")).toBe("https://m.test/open?#x=1&tool=json");
    expect(panelUrl("https://m.test/json")).toBe("https://m.test/json");
    expect(handoverId(panelUrl("https://m.test/open#x=1&tool=json"))).toBe("1");
    expect(handoverId("https://m.test/")).toBeUndefined();
    expect(handoverId(undefined)).toBeUndefined();
  });

  it("is only opened, without a new address, when its page is kept", async () => {
    const { impl, calls } = api();
    expect(await openMorph(impl, "https://m.test/", "panel", 4, true)).toBe("panel");
    expect(calls).toEqual(["open"]);
  });

  it("keeps handed-over content when the shortcut has nothing but the home page to show", async () => {
    const kept = api({ path: used });
    expect(await openMorphLater(kept.impl, Promise.resolve("https://m.test/"), "panel", 4)).toBe("panel");
    expect(kept.calls).toEqual(["open"]);
    // A tool, or a browser that does not report closing (the address may be an old one): loaded as before.
    const tool = api({ path: used });
    await openMorphLater(tool.impl, Promise.resolve("https://m.test/json"), "panel", 4);
    expect(tool.calls).toEqual(["open", "setOptions"]);
    const old = api({ path: used, closing: false });
    await openMorphLater(old.impl, Promise.resolve("https://m.test/"), "panel", 4);
    expect(old.calls).toEqual(["open", "setOptions"]);
  });

  it("goes back to the home page only from an address with an id, and only from that id", async () => {
    const closed = api({ path: used });
    await resetHandover(closed.impl, "https://m.test", 9);
    expect(closed.mocks.sidePanel.setOptions).toHaveBeenCalledWith({
      tabId: 9,
      path: "https://m.test/",
      enabled: true,
    });
    const newer = api({ path: used });
    await resetHandover(newer.impl, "https://m.test", 9, { id: "2" });
    expect(newer.calls).toEqual([]);
    const home = api();
    await resetHandover(home.impl, "https://m.test", 9);
    expect(home.calls).toEqual([]);
  });

  it("loads the home page over a hand-over that failed", async () => {
    const { impl, calls } = api({ path: used });
    const failed = (id: string) => Promise.resolve(id === "1");
    await openMorphLater(impl, Promise.resolve("https://m.test/"), "panel", 4, failed);
    expect(calls).toEqual(["open", "setOptions"]);
  });
});

describe("a closed panel and a newer hand-over", () => {
  const next = "https://m.test/open#x=2";

  it("leaves an address whose id Morph has not taken yet (the closing was reported late)", async () => {
    const { impl, calls } = api({ path: panelUrl(next) });
    await resetHandover(impl, "https://m.test", 9, { waiting: (id) => Promise.resolve(id === "2") });
    expect(calls).toEqual([]);
    await resetHandover(impl, "https://m.test", 9, { waiting: () => Promise.resolve(false) });
    expect(calls).toEqual(["setOptions"]);
  });

  it("lets a hand-over win that lands while the reset is still asking", async () => {
    const { impl, mocks } = api({ path: "https://m.test/open?#x=1" });
    let answer: (waiting: boolean) => void = () => undefined;
    const waiting = vi.fn(() => new Promise<boolean>((resolve) => (answer = resolve)));
    const reset = resetHandover(impl, "https://m.test", 9, { waiting });
    await vi.waitFor(() => {
      expect(waiting).toHaveBeenCalled();
    });
    await openMorph(impl, next, "panel", 9);
    answer(false);
    await reset;
    expect(mocks.sidePanel.setOptions).toHaveBeenCalledTimes(1);
    expect(mocks.sidePanel.setOptions).toHaveBeenCalledWith({ tabId: 9, path: panelUrl(next), enabled: true });
  });

  it("lets a hand-over of the popup win, which this page's count does not know", async () => {
    const { impl, mocks, calls } = api({ path: "https://m.test/open?#x=1" });
    const waiting = () => {
      mocks.sidePanel.getOptions.mockImplementation(() => Promise.resolve({ path: panelUrl(next) }));
      return Promise.resolve(false);
    };
    await resetHandover(impl, "https://m.test", 9, { waiting });
    expect(calls).toEqual([]);
  });

  it("lets a hand-over win that lands before the browser answered getOptions", async () => {
    const { impl, mocks } = api({ path: "https://m.test/open?#x=1" });
    const reset = resetHandover(impl, "https://m.test", 9);
    await Promise.all([reset, openMorph(impl, next, "panel", 9)]);
    expect(mocks.sidePanel.setOptions).toHaveBeenCalledTimes(1);
  });
});

describe("a browser without a side panel", () => {
  it("opens tabs and has nothing to reset", async () => {
    const { mocks } = api();
    const impl = { tabs: mocks.tabs } as unknown as OpenApi;
    expect(await openMorph(impl, "https://m.test/", "panel", 4)).toBe("tab");
    expect(await openMorphLater(impl, Promise.resolve("https://m.test/"), "panel", 4)).toBe("tab");
    expect(mocks.tabs.create).toHaveBeenCalledTimes(2);
    await expect(resetHandover(impl, "https://m.test", 4)).resolves.toBeUndefined();
    await expect(resetPanel(impl, "https://m.test", 4)).resolves.toBeUndefined();
  });
});
