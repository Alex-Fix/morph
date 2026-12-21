import { describe, expect, it, vi } from "vitest";
import { fetchBytes, pageReadImage, readImage, type ImageReaders, type ReadResult } from "../src/image-read.ts";
import { MAX_IMAGE_BYTES } from "../src/protocol.ts";
import { PNG, toBase64 } from "./helpers.ts";

function readers(over: Partial<ImageReaders> = {}) {
  const mocks = {
    fetchImage: vi.fn<ImageReaders["fetchImage"]>(() => Promise.resolve(undefined)),
    hasHostPermission: vi.fn<ImageReaders["hasHostPermission"]>(() => Promise.resolve(false)),
    readInPage: vi.fn<ImageReaders["readInPage"]>(() => Promise.resolve(undefined)),
  };
  const impl: ImageReaders = {
    fetchImage: (url, credentials, signal) => mocks.fetchImage(url, credentials, signal),
    hasHostPermission: (origin) => mocks.hasHostPermission(origin),
    readInPage: (url) => mocks.readInPage(url),
    ...over,
  };
  return Object.assign(impl, { mocks });
}

describe("readImage", () => {
  it("decodes a data: image without any fetch", async () => {
    const r = readers();
    const stored = await readImage(`data:image/png;base64,${toBase64(PNG)}`, { tool: "bgremove" }, r);
    expect(stored).toMatchObject({ kind: "image", mime: "image/png", tool: "bgremove" });
    expect(r.mocks.fetchImage).not.toHaveBeenCalled();
    expect(r.mocks.readInPage).not.toHaveBeenCalled();
  });

  it("fetches an http(s) image without cookies first", async () => {
    const r = readers();
    r.mocks.fetchImage.mockResolvedValue(PNG);
    expect(await readImage("https://x.test/a.png", {}, r)).toMatchObject({ kind: "image" });
    expect(r.mocks.fetchImage).toHaveBeenCalledOnce();
    expect(r.mocks.fetchImage).toHaveBeenCalledWith("https://x.test/a.png", "omit", undefined);
    expect(r.mocks.hasHostPermission).not.toHaveBeenCalled();
  });

  it("retries with cookies only when the site was granted", async () => {
    const granted = readers();
    granted.mocks.hasHostPermission.mockResolvedValue(true);
    granted.mocks.fetchImage.mockImplementation((_url, credentials) =>
      Promise.resolve(credentials === "include" ? PNG : undefined),
    );
    expect(await readImage("https://x.test/a.png", {}, granted)).toMatchObject({ kind: "image" });
    expect(granted.mocks.hasHostPermission).toHaveBeenCalledWith("https://x.test");
    expect(granted.mocks.fetchImage).toHaveBeenCalledTimes(2);

    const denied = readers();
    expect(await readImage("https://x.test/a.png", {}, denied)).toMatchObject({ kind: "error", error: "unreadable" });
    expect(denied.mocks.fetchImage).toHaveBeenCalledOnce();
  });

  it("falls back to reading in the page, then to the unreadable marker", async () => {
    const page = readers({ readInPage: vi.fn(() => Promise.resolve<ReadResult>(PNG)) });
    expect(await readImage("https://x.test/a.png", {}, page)).toMatchObject({ kind: "image" });
    expect(await readImage("https://x.test/a.png", { tool: "photo" }, readers())).toEqual({
      kind: "error",
      error: "unreadable",
      tool: "photo",
    });
  });

  it("reads blob: images only in the page", async () => {
    const r = readers({ readInPage: vi.fn(() => Promise.resolve<ReadResult>(PNG)) });
    expect(await readImage("blob:https://x.test/uuid", {}, r)).toMatchObject({ kind: "image" });
    expect(r.mocks.fetchImage).not.toHaveBeenCalled();
  });

  it("does not try other schemes", async () => {
    const r = readers();
    expect(await readImage("file:///tmp/a.png", {}, r)).toMatchObject({ error: "unreadable" });
    expect(await readImage("not a url", {}, r)).toMatchObject({ error: "unreadable" });
    expect(r.mocks.readInPage).not.toHaveBeenCalled();
  });

  it("passes on too_large and unsupported", async () => {
    const big = readers({ fetchImage: vi.fn(() => Promise.resolve<ReadResult>("too_large")) });
    expect(await readImage("https://x.test/a.png", {}, big)).toMatchObject({ error: "too_large" });
    const svg = readers({ fetchImage: vi.fn(() => Promise.resolve<ReadResult>(new TextEncoder().encode("<svg/>"))) });
    expect(await readImage("https://x.test/a.svg", {}, svg)).toMatchObject({ error: "unsupported" });
  });
});

describe("fetchBytes", () => {
  const response = (body: BodyInit, init?: ResponseInit) =>
    (() => Promise.resolve(new Response(body, init))) as typeof fetch;
  it("returns the bytes", async () => {
    expect(await fetchBytes("https://x.test", "omit", response(PNG))).toEqual(PNG);
  });
  it("is undefined for an error status or a failed request", async () => {
    expect(await fetchBytes("https://x.test", "omit", response("", { status: 404 }))).toBeUndefined();
    expect(
      await fetchBytes("https://x.test", "omit", () => Promise.reject(new TypeError("Failed to fetch"))),
    ).toBeUndefined();
  });
  it("refuses a declared size over the limit before reading", async () => {
    const fetchFn = response("x", { headers: { "content-length": String(MAX_IMAGE_BYTES + 1) } });
    expect(await fetchBytes("https://x.test", "omit", fetchFn)).toBe("too_large");
  });
});

describe("fetchBytes limits and abort", () => {
  /** A body that never ends: chunks of `size` bytes, counted, until the consumer cancels. */
  function endless(size: number) {
    const counter = { pulled: 0, cancelled: false };
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        counter.pulled += size;
        controller.enqueue(new Uint8Array(size));
      },
      cancel() {
        counter.cancelled = true;
      },
    });
    return { counter, fetchFn: (() => Promise.resolve(new Response(body))) as typeof fetch };
  }

  it("stops reading at the limit when content-length is missing", async () => {
    const { counter, fetchFn } = endless(5_000_000);
    expect(await fetchBytes("https://x.test", "omit", fetchFn)).toBe("too_large");
    expect(counter.pulled).toBeLessThanOrEqual(MAX_IMAGE_BYTES + 3 * 5_000_000);
    await vi.waitFor(() => {
      expect(counter.cancelled).toBe(true);
    });
  });

  it("aborts the request on overflow", async () => {
    let seen: AbortSignal | undefined;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(new Uint8Array(MAX_IMAGE_BYTES));
        controller.enqueue(new Uint8Array(1));
      },
    });
    const fetchFn = ((_url: string, init?: RequestInit) => {
      seen = init?.signal ?? undefined;
      return Promise.resolve(new Response(body));
    }) as unknown as typeof fetch;
    expect(await fetchBytes("https://x.test", "omit", fetchFn)).toBe("too_large");
    expect(seen?.aborted).toBe(true);
  });

  it("follows the caller's signal: abort cancels the request", async () => {
    let seen: AbortSignal | undefined;
    const fetchFn = ((_url: string, init?: RequestInit) => {
      seen = init?.signal ?? undefined;
      return new Promise((_resolve, reject) => {
        seen?.addEventListener("abort", () => {
          reject(new DOMException("aborted", "AbortError"));
        });
      });
    }) as unknown as typeof fetch;
    const caller = new AbortController();
    const result = fetchBytes("https://x.test", "omit", fetchFn, caller.signal);
    caller.abort();
    expect(await result).toBeUndefined();
    expect(seen?.aborted).toBe(true);
  });

  it("does not start when the signal is already aborted", async () => {
    const fetchFn = vi.fn() as unknown as typeof fetch;
    const caller = new AbortController();
    caller.abort();
    expect(await fetchBytes("https://x.test", "omit", fetchFn, caller.signal)).toBeUndefined();
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe("readImage after an abort", () => {
  it("makes no cookie retry and no page read", async () => {
    const caller = new AbortController();
    const fetchImage = vi.fn(() => {
      caller.abort();
      return Promise.resolve<ReadResult>(undefined);
    });
    const r = readers({ fetchImage, hasHostPermission: vi.fn(() => Promise.resolve(true)) });
    expect(await readImage("https://x.test/a.png", {}, r, caller.signal)).toMatchObject({ error: "unreadable" });
    expect(fetchImage).toHaveBeenCalledTimes(1);
    expect(r.mocks.readInPage).not.toHaveBeenCalled();
  });
});

describe("pageReadImage (runs inside the page)", () => {
  it("refuses an oversize body without content-length after reading only up to the limit", async () => {
    let pulled = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 10;
        controller.enqueue(new Uint8Array(10));
      },
    });
    vi.stubGlobal("fetch", () => Promise.resolve(new Response(body)));
    expect(await pageReadImage("blob:x", 25)).toEqual({ error: "too_large" });
    expect(pulled).toBeLessThanOrEqual(60);
    vi.unstubAllGlobals();
  });
  it("refuses a declared size over the limit", async () => {
    vi.stubGlobal("fetch", () => Promise.resolve(new Response("x", { headers: { "content-length": "99" } })));
    expect(await pageReadImage("blob:x", 10)).toEqual({ error: "too_large" });
    vi.unstubAllGlobals();
  });
  it("returns base64, or null when the fetch fails", async () => {
    vi.stubGlobal("fetch", () => Promise.resolve(new Response(PNG)));
    expect(await pageReadImage("blob:x", MAX_IMAGE_BYTES)).toEqual({ base64: toBase64(PNG) });
    expect(await pageReadImage("blob:x", 4)).toEqual({ error: "too_large" });
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Failed to fetch")));
    expect(await pageReadImage("https://other.test/a.png", MAX_IMAGE_BYTES)).toBeNull();
    vi.unstubAllGlobals();
  });
});
