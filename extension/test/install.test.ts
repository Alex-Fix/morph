import { describe, expect, it, vi } from "vitest";
import { onInstalled } from "../src/install.ts";

const run = (details: { reason?: string } | undefined, openTab = vi.fn(() => Promise.resolve())) => {
  const deps = { rebuildMenus: vi.fn(() => Promise.resolve()), cleanUp: vi.fn(() => Promise.resolve()), openTab };
  onInstalled(details, deps);
  return deps;
};

describe("runtime.onInstalled (#317)", () => {
  it("opens the welcome page of the package after the first install", () => {
    const { openTab, rebuildMenus, cleanUp } = run({ reason: "install" });
    expect(openTab.mock.calls).toEqual([["welcome.html"]]);
    expect(rebuildMenus).toHaveBeenCalledOnce();
    expect(cleanUp).toHaveBeenCalledOnce();
  });

  it.each([{ reason: "update" }, { reason: "chrome_update" }, { reason: "shared_module_update" }, {}, undefined])(
    "only rebuilds the menus for %o",
    (details) => {
      const { openTab, rebuildMenus, cleanUp } = run(details);
      expect(openTab).not.toHaveBeenCalled();
      expect(rebuildMenus).toHaveBeenCalledOnce();
      expect(cleanUp).toHaveBeenCalledOnce();
    },
  );

  it("builds the menus when the tab cannot be opened", () => {
    const refused = vi.fn(() => Promise.reject(new Error("no window")));
    expect(run({ reason: "install" }, refused).rebuildMenus).toHaveBeenCalledOnce();
  });
});
