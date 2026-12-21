import { describe, expect, it } from "vitest";
import {
  buildImagePayload,
  buildTextPayload,
  decodeDataUrl,
  imageName,
  sniffImageMime,
  sourceOf,
  toResponse,
} from "../src/payload.ts";
import { MAX_IMAGE_BYTES, MAX_TEXT_BYTES } from "../src/protocol.ts";
import { JPEG, PNG, SVG, toBase64 } from "./helpers.ts";

describe("text payloads", () => {
  it("keeps the text exactly, with the tool and only the host of the page", () => {
    const text = '{\n  "a": 1\t}\r\n  ';
    const stored = buildTextPayload(text, { tool: "json", pageUrl: "https://docs.example.com/a/b?token=secret#x" });
    expect(stored).toEqual({ kind: "text", text, tool: "json", source: { host: "docs.example.com" } });
    expect(JSON.stringify(stored)).not.toContain("secret");
  });

  it("leaves tool and source out when there are none", () => {
    expect(buildTextPayload("x", {})).toEqual({ kind: "text", text: "x" });
    expect(buildTextPayload("x", { pageUrl: "chrome://settings" })).toEqual({ kind: "text", text: "x" });
  });

  it("accepts exactly 5 MB and refuses more, counted in UTF-8 bytes", () => {
    expect(buildTextPayload("a".repeat(MAX_TEXT_BYTES), {}).kind).toBe("text");
    expect(buildTextPayload("a".repeat(MAX_TEXT_BYTES + 1), {})).toMatchObject({ kind: "error", error: "too_large" });
    // 2 bytes per character: half the characters already exceed the limit.
    expect(buildTextPayload("é".repeat(MAX_TEXT_BYTES / 2 + 1), {})).toMatchObject({ error: "too_large" });
  });

  it("treats no selection as unsupported", () => {
    expect(buildTextPayload(undefined, {})).toMatchObject({ kind: "error", error: "unsupported" });
    expect(buildTextPayload("", {})).toMatchObject({ kind: "error", error: "unsupported" });
  });
});

describe("images", () => {
  it("recognises the six types by their bytes, not by what a server says", () => {
    expect(sniffImageMime(PNG)).toBe("image/png");
    expect(sniffImageMime(JPEG)).toBe("image/jpeg");
    expect(sniffImageMime(new TextEncoder().encode("GIF89a......"))).toBe("image/gif");
    expect(sniffImageMime(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))).toBe("image/webp");
    expect(sniffImageMime(Uint8Array.from([0x42, 0x4d, ...new Array<number>(30).fill(0)]))).toBe("image/bmp");
    expect(sniffImageMime(Uint8Array.from([0, 0, 0, 0x1c, ...new TextEncoder().encode("ftypavif"), 0, 0, 0, 0]))).toBe(
      "image/avif",
    );
  });

  it("refuses other types (SVG, text) as unsupported", () => {
    expect(sniffImageMime(SVG)).toBeUndefined();
    expect(buildImagePayload(SVG, "https://x.test/a.svg", {})).toMatchObject({ kind: "error", error: "unsupported" });
  });

  it("refuses an image over 25 MB", () => {
    const big = new Uint8Array(MAX_IMAGE_BYTES + 1);
    big.set(PNG);
    expect(buildImagePayload(big, "https://x.test/a.png", {})).toMatchObject({ kind: "error", error: "too_large" });
  });

  it("builds the response with base64, the name and the tool", () => {
    const stored = buildImagePayload(PNG, "https://x.test/pics/Cat%20photo.png?s=1", {
      tool: "bgremove",
      pageUrl: "https://x.test/page",
    });
    expect(toResponse(stored)).toEqual({
      ok: true,
      v: 1,
      kind: "image",
      mime: "image/png",
      base64: toBase64(PNG),
      name: "Cat photo.png",
      tool: "bgremove",
      source: { host: "x.test" },
    });
  });

  it("names odd files image.<ext>", () => {
    expect(imageName("https://x.test/a/b", "image/webp")).toBe("image.webp");
    expect(imageName("https://x.test/a/<x>.png", "image/png")).toBe("image.png");
    expect(imageName("data:image/png;base64,AAAA", "image/png")).toBe("image.png");
  });

  it("maps an error payload to the protocol failure", () => {
    expect(toResponse({ kind: "error", error: "unreadable" })).toEqual({ ok: false, v: 1, error: "unreadable" });
  });
});

describe("data: URLs", () => {
  it("decodes base64 and percent-encoded data", () => {
    expect(decodeDataUrl(`data:image/png;base64,${toBase64(PNG)}`)).toEqual(PNG);
    expect(decodeDataUrl("data:text/plain,a%20b%C3%A9")).toEqual(new TextEncoder().encode("a bé"));
  });

  it("rejects malformed and oversized ones", () => {
    expect(decodeDataUrl("data:image/png;base64")).toBeUndefined();
    expect(decodeDataUrl("data:image/png;base64,@@@")).toBeUndefined();
    expect(decodeDataUrl("https://x.test/a.png")).toBeUndefined();
    expect(decodeDataUrl(`data:image/png;base64,${"A".repeat(40_000_000)}`)).toBe("too_large");
    // Plain text bigger than the limit is refused by its size, before a byte array is built.
    expect(decodeDataUrl(`data:image/png,${"a".repeat(MAX_IMAGE_BYTES + 1)}`)).toBe("too_large");
    expect(decodeDataUrl(`data:image/png,${"%FF".repeat(1000)}`)).toEqual(new Uint8Array(1000).fill(0xff));
    expect(decodeDataUrl("data:image/png,%GG")).toBeUndefined();
    expect(decodeDataUrl("data:image/png,%4")).toBeUndefined();
    expect(decodeDataUrl("data:text/plain,a\u{1F600}%41\uD800")).toEqual(new TextEncoder().encode("a\u{1F600}A\uFFFD"));
  });
});

describe("sourceOf", () => {
  it("is the host name only", () => {
    expect(sourceOf("https://a.example.com:8443/x?y=1")).toEqual({ host: "a.example.com" });
    expect(sourceOf("file:///etc/passwd")).toBeUndefined();
    expect(sourceOf("nonsense")).toBeUndefined();
    expect(sourceOf(undefined)).toBeUndefined();
  });
});
