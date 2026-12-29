import { describe, expect, it } from "vitest";
import { createFinder, rowContent } from "../src/finder.ts";
import { message } from "./helpers.ts";
import { MAX_RESULTS, popupView, QUICK_START } from "../src/popup/model.ts";
import { TOOLS } from "../src/tools.ts";

const finder = createFinder(message("en"));
const view = (query: string, recent: string[] = []) => popupView(query, recent, TOOLS, finder);
const contents = (query: string, recent: string[] = []) => view(query, recent).rows.map(rowContent);

describe("popup list", () => {
  it("shows recent tools first, in order", () => {
    expect(view("", ["hash", "json"]).heading).toBe("recent");
    expect(contents("", ["hash", "json"])).toEqual(["hash", "json"]);
  });
  it("shows the quick start when there is no history", () => {
    expect(view(" ").heading).toBe("quickStart");
    expect(contents(" ")).toEqual([...QUICK_START]);
  });
  it("searches by name and alias", () => {
    expect(contents("jw")).toContain("gen");
    expect(view("jw").heading).toBe("results");
    expect(contents("zzzz", ["json"])).toEqual([]);
  });
  it("offers the page's QR code only on a web page", () => {
    expect(contents("qr page")).toContain("action:qr-page");
    expect(popupView("qr page", [], TOOLS, finder, false).rows.map(rowContent)).not.toContain("action:qr-page");
  });
  it("puts jobs above the tools, at most eight rows, and an exact id or alias first", () => {
    expect(contents("pdf merge").slice(0, 2)).toEqual(["job:pdf-merge", "pdf"]);
    expect(contents("convert").length).toBeLessThanOrEqual(MAX_RESULTS);
    expect(contents("ocr")[0]).toBe("photo");
    expect(contents("b64")[0]).toBe("hash");
  });
});
