// Turns what the user picked (selected text, an image address) into the payload Morph takes. Pure code: the browser
// parts (fetching, injecting) are in image-read.ts and background/.
import {
  MAX_IMAGE_BYTES,
  MAX_TEXT_BYTES,
  type FailureReason,
  type ImageMime,
  type ImageResponse,
  type Source,
  type TakeResponse,
  type TextResponse,
  type Via,
} from "./protocol.ts";

/**
 * What the one-time store keeps. Images stay as bytes until they are taken (base64 is a third larger).
 * `panelTabId` is the tab whose side panel was pointed at the one-time id: when the id is taken or expires, that panel
 * goes back to Morph's home. It is never sent to Morph (toResponse picks fields by name).
 */
export type Stored = (
  | { kind: "text"; text: string; tool?: string; source?: Source; putback?: string; via?: Via }
  | {
      kind: "image";
      mime: ImageMime;
      bytes: ArrayBuffer;
      name?: string;
      tool?: string;
      source?: Source;
      via?: "entered";
    }
  | { kind: "error"; error: Exclude<FailureReason, "gone">; tool?: string; source?: Source }
) & { panelTabId?: number };

export interface Context {
  tool?: string | undefined;
  /** The page address (info.pageUrl): only its host name is ever kept. */
  pageUrl?: string | undefined;
}

const encoder = new TextEncoder();

/** The page's host name for the "From the page you were on" chip; never the address, title or surroundings. */
export function sourceOf(pageUrl: string | undefined): Source | undefined {
  if (pageUrl === undefined) return undefined;
  try {
    const url = new URL(pageUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
    return url.hostname === "" ? undefined : { host: url.hostname };
  } catch {
    return undefined;
  }
}

function withContext<T extends object>(base: T, ctx: Context): T & { tool?: string; source?: Source } {
  const out: T & { tool?: string; source?: Source } = { ...base };
  if (ctx.tool !== undefined) out.tool = ctx.tool;
  const source = sourceOf(ctx.pageUrl);
  if (source !== undefined) out.source = source;
  return out;
}

export function errorPayload(error: Exclude<FailureReason, "gone">, ctx: Context): Stored {
  return withContext({ kind: "error" as const, error }, ctx);
}

export function buildTextPayload(text: string | undefined, ctx: Context): Stored {
  if (text === undefined || text === "") return errorPayload("unsupported", ctx);
  if (text.length > MAX_TEXT_BYTES || encoder.encode(text).length > MAX_TEXT_BYTES)
    return errorPayload("too_large", ctx);
  return withContext({ kind: "text" as const, text }, ctx);
}

/** Typed or pasted in the extension: Morph then does not say that it came from the page. */
export function entered(stored: Stored): Stored {
  return stored.kind === "error" ? stored : { ...stored, via: "entered" };
}

function ascii(bytes: Uint8Array, from: number, to: number): string {
  return String.fromCharCode(...bytes.subarray(from, to));
}

/** The image type from the first bytes (the declared type of a server or a data: URL is not trusted). */
export function sniffImageMime(bytes: Uint8Array): ImageMime | undefined {
  if (bytes.length >= 8 && bytes[0] === 0x89 && ascii(bytes, 1, 4) === "PNG" && bytes[4] === 0x0d) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 6 && /^GIF8[79]a$/.test(ascii(bytes, 0, 6))) return "image/gif";
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP") return "image/webp";
  if (bytes.length >= 26 && bytes[0] === 0x42 && bytes[1] === 0x4d) return "image/bmp";
  if (bytes.length >= 16 && ascii(bytes, 4, 8) === "ftyp" && /avif|avis/.test(ascii(bytes, 8, 16))) return "image/avif";
  return undefined;
}

const EXTENSIONS: Record<ImageMime, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "image/bmp": "bmp",
};

/** A file name for Morph's File: the last path segment when it is plain, else image.<ext>. Stays on the device. */
export function imageName(srcUrl: string, mime: ImageMime): string {
  const fallback = `image.${EXTENSIONS[mime]}`;
  try {
    const url = new URL(srcUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") return fallback;
    const last = decodeURIComponent(url.pathname.split("/").at(-1) ?? "");
    return /^[\w. -]{1,100}\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(last) ? last : fallback;
  } catch {
    return fallback;
  }
}

/** Bytes to a Stored image, with the size and type checks. */
export function buildImagePayload(bytes: Uint8Array, srcUrl: string, ctx: Context, name?: string): Stored {
  if (bytes.length > MAX_IMAGE_BYTES) return errorPayload("too_large", ctx);
  const mime = sniffImageMime(bytes);
  if (mime === undefined) return errorPayload("unsupported", ctx);
  const copy = bytes.slice().buffer;
  return withContext({ kind: "image" as const, mime, bytes: copy, name: name ?? imageName(srcUrl, mime) }, ctx);
}

export function base64Encode(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export function base64Decode(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const isHex = (code: number): boolean =>
  (code >= 0x30 && code <= 0x39) || (code >= 0x41 && code <= 0x46) || (code >= 0x61 && code <= 0x66);

/** UTF-8 length of `s[from, to)` as TextEncoder would produce it (a lone surrogate is U+FFFD, three bytes). */
function utf8Length(s: string, from: number, to: number): number {
  let n = 0;
  for (let i = from; i < to; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < to && (s.charCodeAt(i + 1) & 0xfc00) === 0xdc00) {
      n += 4;
      i++;
    } else n += 3;
  }
  return n;
}

/**
 * The bytes of the percent-encoded data of a data: URL. The size is worked out first (no array of numbers), so an
 * oversize value is refused before any big allocation, and the result is written straight into one Uint8Array.
 */
function decodePercent(data: string): Uint8Array | "too_large" | undefined {
  let size = 0;
  for (let i = 0; i < data.length;) {
    if (data.charCodeAt(i) === 0x25) {
      if (!isHex(data.charCodeAt(i + 1)) || !isHex(data.charCodeAt(i + 2))) return undefined;
      size += 1;
      i += 3;
    } else {
      let end = data.indexOf("%", i);
      if (end < 0) end = data.length;
      size += utf8Length(data, i, end);
      i = end;
    }
    if (size > MAX_IMAGE_BYTES) return "too_large";
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (let i = 0; i < data.length;) {
    if (data.charCodeAt(i) === 0x25) {
      out[at++] = parseInt(data.slice(i + 1, i + 3), 16);
      i += 3;
    } else {
      let end = data.indexOf("%", i);
      if (end < 0) end = data.length;
      at += encoder.encodeInto(data.slice(i, end), out.subarray(at)).written;
      i = end;
    }
  }
  return out;
}

/** Decodes a data: URL into bytes. Undefined for anything that is not a well-formed data URL. */
export function decodeDataUrl(src: string): Uint8Array | "too_large" | undefined {
  if (!src.startsWith("data:")) return undefined;
  const comma = src.indexOf(",");
  if (comma < 0) return undefined;
  const meta = src.slice(5, comma);
  const data = src.slice(comma + 1);
  // The encoded form is larger than the bytes (a third for base64, up to three times for percent escapes).
  if (data.length > Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 16) return "too_large";
  try {
    if (/;base64$/i.test(meta)) {
      const bytes = base64Decode(decodeURIComponent(data));
      return bytes.length > MAX_IMAGE_BYTES ? "too_large" : bytes;
    }
    return decodePercent(data);
  } catch {
    return undefined;
  }
}

/** The answer to a take: what was stored, as the protocol's JSON. */
export function toResponse(stored: Stored): TakeResponse {
  switch (stored.kind) {
    case "text": {
      const out: TextResponse = { ok: true, v: 1, kind: "text", text: stored.text };
      if (stored.tool !== undefined) out.tool = stored.tool;
      if (stored.source !== undefined) out.source = stored.source;
      if (stored.putback !== undefined) out.putback = { id: stored.putback };
      if (stored.via !== undefined) out.via = stored.via;
      return out;
    }
    case "image": {
      const out: ImageResponse = {
        ok: true,
        v: 1,
        kind: "image",
        mime: stored.mime,
        base64: base64Encode(new Uint8Array(stored.bytes)),
      };
      if (stored.name !== undefined) out.name = stored.name;
      if (stored.tool !== undefined) out.tool = stored.tool;
      if (stored.source !== undefined) out.source = stored.source;
      if (stored.via !== undefined) out.via = stored.via;
      return out;
    }
    case "error":
      return { ok: false, v: 1, error: stored.error };
  }
}
