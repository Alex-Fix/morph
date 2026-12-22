// Screenshots: the pure parts (message check, crop maths, size fallback). The browser parts are in background/ and
// picker.ts. Nothing here reads page content; the image only ever goes into the one-time payload (payload.ts).
import { MAX_IMAGE_BYTES } from "./protocol.ts";

export type CaptureMode = "visible" | "region";
export type CaptureFormat = "png" | "jpeg";

/** The keyboard shortcuts (manifest `commands`) and what each does. */
export const CAPTURE_COMMANDS: Readonly<Record<string, CaptureMode>> = {
  "capture-visible": "visible",
  "capture-region": "region",
};

/** A drag smaller than this (in CSS pixels, either side) is a stray click, not a region. */
export const MIN_REGION_PX = 8;
/** The overlay gives up after this long, so a forgotten picker never stays on the page. */
export const PICKER_TIMEOUT_MS = 120_000;
/** The message the picker sends from the page (the only message a content script may send). */
export const REGION_MESSAGE = "morph.region";

/** The dragged rectangle in CSS pixels of the viewport, with the viewport's size when it was drawn. */
export interface Region {
  x: number;
  y: number;
  w: number;
  h: number;
  vw: number;
  vh: number;
}

const MAX_VIEWPORT = 100_000;
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** Checks the picker's message: right shape, finite numbers, a sane viewport and a rectangle inside it. */
export function parseRegionMessage(message: unknown): Region | undefined {
  if (typeof message !== "object" || message === null || Array.isArray(message)) return undefined;
  const m = message as Record<string, unknown>;
  if (m.type !== REGION_MESSAGE) return undefined;
  const { x, y, w, h, vw, vh } = m;
  if (!isNumber(x) || !isNumber(y) || !isNumber(w) || !isNumber(h) || !isNumber(vw) || !isNumber(vh)) return undefined;
  if (vw < MIN_REGION_PX || vh < MIN_REGION_PX || vw > MAX_VIEWPORT || vh > MAX_VIEWPORT) return undefined;
  if (w < MIN_REGION_PX || h < MIN_REGION_PX) return undefined;
  if (x < 0 || y < 0 || x + w > vw + 1 || y + h > vh + 1) return undefined;
  return { x, y, w, h, vw, vh };
}

/** A pixel box in the captured bitmap. */
export interface CropBox {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/**
 * The part of the bitmap the region covers. The scale is worked out from the bitmap and the viewport, so browser zoom
 * and the display's pixel ratio need no special case. Whole pixels, inside the bitmap, at least one pixel.
 */
export function cropBox(region: Region, bitmapWidth: number, bitmapHeight: number): CropBox | undefined {
  if (bitmapWidth < 1 || bitmapHeight < 1) return undefined;
  const scaleX = bitmapWidth / region.vw;
  const scaleY = bitmapHeight / region.vh;
  const sx = Math.min(Math.max(Math.round(region.x * scaleX), 0), bitmapWidth - 1);
  const sy = Math.min(Math.max(Math.round(region.y * scaleY), 0), bitmapHeight - 1);
  const sw = Math.min(Math.max(Math.round(region.w * scaleX), 1), bitmapWidth - sx);
  const sh = Math.min(Math.max(Math.round(region.h * scaleY), 1), bitmapHeight - sy);
  return { sx, sy, sw, sh };
}

/** The file name Morph shows for a capture: no page title, no address. */
export function captureName(format: CaptureFormat): string {
  return format === "png" ? "screenshot.png" : "screenshot.jpg";
}

/**
 * PNG first (text stays sharp for OCR); a capture over the image limit is encoded again as JPEG once. `encode` gets the
 * format and returns the bytes, or undefined when the browser refused (a blocked page).
 */
export async function encodeWithinLimit(
  encode: (format: CaptureFormat) => Promise<Uint8Array | undefined>,
): Promise<{ bytes: Uint8Array; format: CaptureFormat } | undefined> {
  const png = await encode("png");
  if (png === undefined) return undefined;
  if (png.length <= MAX_IMAGE_BYTES) return { bytes: png, format: "png" };
  const jpeg = await encode("jpeg");
  return { bytes: jpeg ?? png, format: jpeg === undefined ? "png" : "jpeg" };
}
