// Reading the image the user right-clicked, in the order that needs the least power. The browser parts are passed in
// (`ImageReaders`), so the order and the fallbacks are testable without a browser.
import { buildImagePayload, decodeDataUrl, errorPayload, type Context, type Stored } from "./payload.ts";
import { MAX_IMAGE_BYTES } from "./protocol.ts";

export type ReadResult = Uint8Array | "too_large" | undefined;

export interface ImageReaders {
  /** fetch() from the service worker. Undefined when it fails (network, CORS, not ok). */
  fetchImage(url: string, credentials: "omit" | "include", signal?: AbortSignal): Promise<ReadResult>;
  /** Whether the user granted the optional host permission for the image's site. */
  hasHostPermission(origin: string): Promise<boolean>;
  /** Reads the image inside the page that was clicked (activeTab + scripting). Undefined when it cannot. */
  readInPage(srcUrl: string): Promise<ReadResult>;
}

/**
 * 1. data: the bytes are in the address.  2. http(s): a plain fetch from the service worker (no cookies); if that
 * fails and the user granted the site, again with cookies.  3. The page itself (blob: images, same-site images behind
 * a login).  4. Otherwise an `unreadable` marker, and Morph shows its drop zone.
 */
export async function readImage(
  srcUrl: string,
  ctx: Context,
  readers: ImageReaders,
  signal?: AbortSignal,
): Promise<Stored> {
  const done = (result: ReadResult): Stored | undefined => {
    if (result === "too_large") return errorPayload("too_large", ctx);
    if (result === undefined) return undefined;
    return buildImagePayload(result, srcUrl, ctx);
  };

  if (srcUrl.startsWith("data:")) {
    return done(decodeDataUrl(srcUrl)) ?? errorPayload("unreadable", ctx);
  }

  let url: URL;
  try {
    url = new URL(srcUrl);
  } catch {
    return errorPayload("unreadable", ctx);
  }

  if (url.protocol === "http:" || url.protocol === "https:") {
    const plain = done(await readers.fetchImage(srcUrl, "omit", signal));
    if (plain !== undefined) return plain;
    // Timed out or given up: no further requests (the cookie retry in particular).
    if (signal?.aborted === true) return errorPayload("unreadable", ctx);
    if (await readers.hasHostPermission(url.origin)) {
      const withCookies = done(await readers.fetchImage(srcUrl, "include", signal));
      if (withCookies !== undefined) return withCookies;
    }
  } else if (url.protocol !== "blob:") {
    return errorPayload("unreadable", ctx);
  }

  if (signal?.aborted === true) return errorPayload("unreadable", ctx);
  return done(await readers.readInPage(srcUrl)) ?? errorPayload("unreadable", ctx);
}

/**
 * Service-worker fetch: the response bytes, "too_large" past the limit, undefined on any failure. The body is read
 * in chunks with a running byte count, so a missing or false content-length cannot make it buffer more than the
 * limit; on overflow the request is aborted. `signal` lets the caller (the 20 s timeout) cancel it as well.
 */
export async function fetchBytes(
  url: string,
  credentials: "omit" | "include",
  fetchFn: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<ReadResult> {
  const controller = new AbortController();
  const forward = () => {
    controller.abort();
  };
  if (signal?.aborted === true) return undefined;
  signal?.addEventListener("abort", forward, { once: true });
  try {
    const response = await fetchFn(url, { credentials, cache: "force-cache", signal: controller.signal });
    if (!response.ok) return undefined;
    const declared = Number(response.headers.get("content-length"));
    if (declared > MAX_IMAGE_BYTES) {
      controller.abort();
      return "too_large";
    }
    const reader = response.body?.getReader();
    if (reader === undefined) {
      const bytes = new Uint8Array(await response.arrayBuffer());
      return bytes.length > MAX_IMAGE_BYTES ? "too_large" : bytes;
    }
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > MAX_IMAGE_BYTES) {
        controller.abort();
        void reader.cancel().catch(() => undefined);
        return "too_large";
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let at = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, at);
      at += chunk.length;
    }
    return bytes;
  } catch {
    return undefined;
  } finally {
    signal?.removeEventListener("abort", forward);
  }
}

export type PageReadResult = { base64: string } | { error: "too_large" } | null;

/**
 * Runs inside the clicked page through scripting.executeScript, so it must not use anything outside itself (it is
 * serialised). Same-site and blob: images are readable there; a cross-site image without CORS headers is not, and then
 * this returns null.
 */
export async function pageReadImage(src: string, max: number): Promise<PageReadResult> {
  const controller = new AbortController();
  try {
    const response = await fetch(src, { credentials: "include", signal: controller.signal });
    if (!response.ok) return null;
    const declared = Number(response.headers.get("content-length"));
    if (declared > max) {
      controller.abort();
      return { error: "too_large" };
    }
    // Read in chunks with a running count; a blob() would buffer the whole body before its size could be checked.
    const reader = response.body?.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    if (reader === undefined) {
      const buffer = await response.arrayBuffer();
      if (buffer.byteLength > max) return { error: "too_large" };
      chunks.push(new Uint8Array(buffer));
      total = buffer.byteLength;
    } else {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.length;
        if (total > max) {
          controller.abort();
          void reader.cancel().catch(() => undefined);
          return { error: "too_large" };
        }
        chunks.push(value);
      }
    }
    let binary = "";
    for (const chunk of chunks) {
      for (let i = 0; i < chunk.length; i += 0x8000) binary += String.fromCharCode(...chunk.subarray(i, i + 0x8000));
    }
    return { base64: btoa(binary) };
  } catch {
    return null;
  }
}
