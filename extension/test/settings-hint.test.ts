import { describe, expect, it } from "vitest";
import { decodeHint, encodeHint } from "../src/settings-hint.ts";
import { CAPTURE_TOOLS, DEFAULT_SETTINGS } from "../src/settings.ts";

describe("the browser's copy of the settings", () => {
  it("round-trips every place and every capture tool as a valid colour", () => {
    for (const openIn of ["panel", "tab", "app"] as const)
      for (const captureTool of CAPTURE_TOOLS) {
        const color = encodeHint({ ...DEFAULT_SETTINGS, openIn, captureTool });
        expect(color.every((part) => Number.isInteger(part) && part >= 0 && part <= 255)).toBe(true);
        expect(decodeHint(color)).toEqual({ openIn, captureTool });
      }
  });

  it("knows nothing from a colour it did not write", () => {
    for (const color of [
      undefined,
      null,
      [0, 0, 0, 0],
      [0, 0, 0, 255],
      [217, 48, 37, 255],
      [9, 0, 77, 255],
      [0, 0, 77],
    ])
      expect(decodeHint(color)).toBeUndefined();
  });
});
