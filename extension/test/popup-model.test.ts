import { describe, expect, it } from "vitest";
import { popupView, QUICK_START } from "../src/popup/model.ts";
import { TOOLS } from "../src/tools.ts";

describe("popup list", () => {
  it("shows recent tools first, in order", () => {
    const view = popupView("", ["hash", "json"], TOOLS);
    expect(view.heading).toBe("recent");
    expect(view.tools.map((tool) => tool.id)).toEqual(["hash", "json"]);
  });
  it("shows the quick start when there is no history", () => {
    const view = popupView(" ", [], TOOLS);
    expect(view.heading).toBe("quickStart");
    expect(view.tools.map((tool) => tool.id)).toEqual([...QUICK_START]);
  });
  it("searches by name and alias", () => {
    expect(popupView("jw", [], TOOLS).tools.map((tool) => tool.id)).toContain("gen");
    expect(popupView("jw", [], TOOLS).heading).toBe("results");
    expect(popupView("zzzz", ["json"], TOOLS).tools).toEqual([]);
  });
});
