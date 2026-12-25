import { describe, expect, it, vi } from "vitest";
import { createApplier, type ApplyEnv } from "../src/apply.ts";
import { DEFAULT_SETTINGS } from "../src/settings.ts";

function env(over: Partial<ApplyEnv> = {}) {
  const log: string[] = [];
  const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 1));
  const impl: ApplyEnv = {
    loadSettings: async () => {
      log.push("load");
      await tick();
      return DEFAULT_SETTINGS;
    },
    loadSynced: () => Promise.resolve({ pinned: [], recent: [] }),
    removeAllMenus: async () => {
      log.push("removeAll");
      await tick();
    },
    createMenu: async (item) => {
      log.push(`create ${item.id}`);
      await tick();
      return undefined;
    },
    applyToolbar: async () => {
      log.push("toolbar");
      await tick();
    },
    title: (key) => key,
    log: vi.fn(),
    ...over,
  };
  return { impl, log };
}

describe("applyAll", () => {
  it("runs overlapping rebuilds one after the other, never interleaved", async () => {
    const { impl, log } = env();
    const { applyAll } = createApplier(impl);
    await Promise.all([applyAll(false), applyAll(true), applyAll(true)]);
    const firstRemove = log.indexOf("removeAll");
    const secondRemove = log.indexOf("removeAll", firstRemove + 1);
    expect(secondRemove).toBeGreaterThan(firstRemove);
    // Between two removeAll calls there is exactly one full set of creates, each parent created once.
    const between = log.slice(firstRemove, secondRemove).filter((entry) => entry.startsWith("create"));
    expect(new Set(between).size).toBe(between.length);
    expect(between[0]).toBe("create image-bgremove");
    // The toolbar-only run came first and finished before the first rebuild started.
    expect(log.indexOf("toolbar")).toBeLessThan(firstRemove);
    // Every menu created exactly twice overall (two rebuilds), none duplicated within a rebuild.
    const creates = log.filter((entry) => entry === "create image-bgremove");
    expect(creates).toHaveLength(2);
  });

  it("awaits each create and logs only unexpected errors", async () => {
    const messages = ["Cannot create item with duplicate id morph", "Something else broke"];
    const log = vi.fn();
    const { impl } = env({
      log,
      createMenu: (item) =>
        Promise.resolve(item.id === "morph" ? messages[0] : item.id === "image-open" ? messages[1] : undefined),
    });
    await createApplier(impl).applyAll(true);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0]?.[0]).toContain("Something else broke");
  });

  it("keeps working after a failed run", async () => {
    let fail = true;
    const { impl, log } = env({
      loadSettings: () => (fail ? Promise.reject(new Error("idb")) : Promise.resolve(DEFAULT_SETTINGS)),
    });
    const { applyAll } = createApplier(impl);
    await expect(applyAll(true)).rejects.toThrow("idb");
    fail = false;
    await applyAll(false);
    expect(log).toContain("toolbar");
  });
});
