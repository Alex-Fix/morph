import { describe, expect, it } from "vitest";
import {
  CAPTURE_COMMANDS,
  captureName,
  cropBox,
  encodeWithinLimit,
  MIN_REGION_PX,
  parseRegionMessage,
  type Region,
} from "../src/capture.ts";

const message = { type: "morph.region", x: 10, y: 20, w: 100, h: 50, vw: 800, vh: 600 };

describe("region message", () => {
  it("accepts the picker's message", () => {
    expect(parseRegionMessage(message)).toEqual({ x: 10, y: 20, w: 100, h: 50, vw: 800, vh: 600 });
  });
  it("drops extra fields, so nothing else is carried along", () => {
    expect(parseRegionMessage({ ...message, text: "secret" })).not.toHaveProperty("text");
  });
  it.each([
    ["not an object", "x"],
    ["null", null],
    ["an array", []],
    ["another type", { ...message, type: "morph.take" }],
    ["a string number", { ...message, w: "100" }],
    ["NaN", { ...message, x: Number.NaN }],
    ["Infinity", { ...message, h: Infinity }],
    ["too small", { ...message, w: MIN_REGION_PX - 1 }],
    ["negative origin", { ...message, x: -5 }],
    ["outside the viewport", { ...message, x: 790 }],
    ["a huge viewport", { ...message, vw: 1e9 }],
  ])("rejects %s", (_name, value) => {
    expect(parseRegionMessage(value)).toBeUndefined();
  });
});

describe("crop box", () => {
  const region: Region = { x: 10, y: 20, w: 100, h: 50, vw: 800, vh: 600 };
  it("is the same size at a pixel ratio of 1", () => {
    expect(cropBox(region, 800, 600)).toEqual({ sx: 10, sy: 20, sw: 100, sh: 50 });
  });
  it("scales by the bitmap, so display scaling and browser zoom need no special case", () => {
    expect(cropBox(region, 1600, 1200)).toEqual({ sx: 20, sy: 40, sw: 200, sh: 100 });
    expect(cropBox(region, 1000, 750)).toEqual({ sx: 13, sy: 25, sw: 125, sh: 63 });
  });
  it("stays inside the bitmap", () => {
    expect(cropBox({ ...region, x: 700, w: 101 }, 800, 600)).toEqual({ sx: 700, sy: 20, sw: 100, sh: 50 });
    expect(cropBox({ ...region, x: 800, y: 600, w: 8, h: 8 }, 800, 600)).toEqual({ sx: 799, sy: 599, sw: 1, sh: 1 });
  });
  it("refuses an empty bitmap", () => {
    expect(cropBox(region, 0, 0)).toBeUndefined();
  });
});

describe("names and shortcuts", () => {
  it("never puts a page title or address in the file name", () => {
    expect(captureName("png")).toBe("screenshot.png");
    expect(captureName("jpeg")).toBe("screenshot.jpg");
  });
  it("maps the two manifest commands", () => {
    expect(CAPTURE_COMMANDS).toEqual({ "capture-visible": "visible", "capture-region": "region" });
  });
});

describe("size fallback", () => {
  it("keeps the PNG when it fits", async () => {
    const bytes = new Uint8Array(10);
    expect(await encodeWithinLimit(() => Promise.resolve(bytes))).toEqual({ bytes, format: "png" });
  });
  it("asks for a JPEG once when the PNG is over 25 MB", async () => {
    const calls: string[] = [];
    const result = await encodeWithinLimit((format) => {
      calls.push(format);
      return Promise.resolve(new Uint8Array(format === "png" ? 25_000_001 : 5));
    });
    expect(calls).toEqual(["png", "jpeg"]);
    expect(result?.format).toBe("jpeg");
  });
  it("gives up quietly when the browser refuses", async () => {
    expect(await encodeWithinLimit(() => Promise.resolve(undefined))).toBeUndefined();
  });
});
