import { describe, expect, it } from "vitest";
import { armPicker, normalizePickers, takePicker } from "../src/picker-state.ts";

describe("picker state", () => {
  it("drops expired and malformed entries", () => {
    expect(normalizePickers({ "1": 200, "2": 50, "3": "x", "4": Number.NaN }, 100)).toEqual({ "1": 200 });
    expect(normalizePickers(undefined, 100)).toEqual({});
    expect(normalizePickers("x", 100)).toEqual({});
  });
  it("accepts a live picker once", async () => {
    await armPicker(11, 1_000, 0);
    expect(await takePicker(11, 500)).toBe(true);
    expect(await takePicker(11, 500)).toBe(false);
  });
  it("refuses another tab and an expired picker", async () => {
    await armPicker(21, 1_000, 0);
    expect(await takePicker(22, 500)).toBe(false);
    expect(await takePicker(21, 1_500)).toBe(false);
  });
});
