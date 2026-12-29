import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { resolveTool } from "../../web/src/app/core/extension/tool-map.ts";
import { createFinder } from "../src/finder.ts";
import { MAX_IMAGE_BYTES } from "../src/protocol.ts";
import { describeHeld, forTool, judgeFiles, judgeText, toolLabel, type Held, type Pasted } from "../src/popup/paste.ts";
import { routeOf, toolIdOf, findTool } from "../src/tools.ts";
import { JPEG, message, PNG, SVG } from "./helpers.ts";

const TOKEN = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2ln";
const t = (key: string, sub?: string) => (sub === undefined ? key : `${key}(${sub})`);
const finder = createFinder(message("en"));

const file = (bytes: Uint8Array<ArrayBuffer>, name = "image.png") => new File([bytes], name);
/** The first bytes of the other types Morph takes. */
const start = (text: string, length = 40) => {
  const bytes = new Uint8Array(length);
  bytes.set(new TextEncoder().encode(text));
  return bytes;
};
const GIF = start("GIF89a");
const BMP = start("BM");
const AVIF = start("\0\0\0\u001cftypavif");
const WEBP = start("RIFF\0\0\0\0WEBP");

function held(pasted: Pasted | undefined): Held {
  if (pasted?.do !== "hold") throw new Error(`not held: ${JSON.stringify(pasted)}`);
  return pasted.held;
}

describe("pasted text (#318)", () => {
  it.each([
    ["json", '{"a":1}', "json"],
    ["jwt", TOKEN, "jwt"],
    ["base64", "SGVsbG8gV29ybGQ=", "base64"],
    ["urlencoded", "Hello%20World%21", "urldecode"],
    ["timestamp", "1700000000", "timestamp"],
    ["color", "#0066cc", "color"],
    ["cron", "*/5 * * * *", "cron"],
    ["regex", "/^\\d{3}$/", "regex"],
    ["csv", "a;b\n1;2", "data"],
    ["xml", "<a><b>1</b></a>", "data"],
    ["link", "https://example.com/a?b=c", "qr"],
  ])("%s is held, with the tool that fits first", (kind, text, first) => {
    const { stored, looksLike, tools } = held(judgeText(text, []));
    expect(looksLike).toBe(kind);
    expect(tools[0]).toBe(first);
    // No host: this is not from the page.
    expect(stored).toEqual({ kind: "text", text, via: "entered" });
  });

  it("a link is a QR code, or encode and decode", () => {
    expect(held(judgeText(" https://example.com/a \n", []))).toMatchObject({
      stored: { text: "https://example.com/a" },
      tools: ["qr", "url"],
    });
    expect(held(judgeText("https://example.com/a%20b", [])).tools).toEqual(["qr", "urldecode"]);
  });

  it("long text and several lines get all text tools", () => {
    for (const text of ["some words ".repeat(10), "first line\nsecond line"])
      expect(held(judgeText(text, []))).toMatchObject({ looksLike: null, stored: { text }, tools: { length: 10 } });
  });

  it("short plain text and an amount go into the box", () => {
    for (const text of ["merge pdf", "merge pdf\r\n", "10 km", "10 km in miles"])
      expect(judgeText(text, []), text).toEqual({ do: "type", text: text.trim() });
    expect(judgeText(" \n", [])).toEqual({ do: "nothing" });
  });

  it("holds nothing of a text that is too long, in characters or in bytes", () => {
    const tooLong = { do: "problem", message: "popupTextTooLong" };
    expect(judgeText("a".repeat(2_000_001), [])).toEqual(tooLong);
    expect(judgeText("字".repeat(1_900_000), [])).toEqual(tooLong);
    expect(held(judgeText("word ".repeat(400_000), [])).stored.kind).toBe("text");
  });

  it("wins over a picture beside it, unless it is only the name of the file", () => {
    expect(held(judgeText("a\tb\n1\t2", [{ name: "image.png" }])).looksLike).toBe("csv");
    expect(judgeText("photo.png", [{ name: "photo.png" }])).toBeUndefined();
    expect(judgeText("", [{ name: "photo.png" }])).toBeUndefined();
  });
});

describe("pasted files (#318)", () => {
  it.each([
    ["PNG", PNG, ["photo", "ocr", "image", "datauri", "bgremove"]],
    ["JPEG", JPEG, ["photo", "ocr", "image", "datauri", "bgremove"]],
    ["WebP", WEBP, ["photo", "ocr", "image", "datauri", "bgremove"]],
    ["GIF", GIF, ["photo", "ocr", "datauri"]],
    ["BMP", BMP, ["photo", "ocr", "datauri"]],
    ["AVIF", AVIF, ["photo", "ocr", "datauri"]],
  ])("%s gets the tools that take it", async (_name, bytes, tools) => {
    const image = held(await judgeFiles([file(Uint8Array.from(bytes), "picture")]));
    expect(image.tools).toEqual(tools);
    expect(image.stored).toMatchObject({ kind: "image", name: "picture", via: "entered" });
    expect(image.stored).not.toHaveProperty("source");
  });

  it("goes by the bytes, not by the name", async () => {
    const image = held(await judgeFiles([file(Uint8Array.from(JPEG), "x.png")]));
    expect(image.stored).toMatchObject({ mime: "image/jpeg" });
  });

  it("holds no other file, no broken one and no two", async () => {
    const no = { do: "problem", message: "popupPasteUnsupported" };
    expect(await judgeFiles([file(Uint8Array.from(SVG), "a.svg")])).toEqual(no);
    expect(await judgeFiles([file(start("%PDF-1.7"), "a.png")])).toEqual(no);
    expect(await judgeFiles([file(Uint8Array.from(PNG)), file(Uint8Array.from(PNG))])).toEqual(no);
    const broken = { name: "a.png", size: 20, arrayBuffer: () => Promise.reject(new Error("gone")) };
    expect(await judgeFiles([broken])).toEqual(no);
  });

  it("does not even read an image over 25 MB", async () => {
    const arrayBuffer = () => {
      throw new Error("read");
    };
    const big = { name: "a.png", size: MAX_IMAGE_BYTES + 1, arrayBuffer };
    expect(await judgeFiles([big])).toEqual({ do: "problem", message: "popupImageTooLarge" });
  });
});

describe("what is shown and sent (#318)", () => {
  it("has a name that Morph and the tool list know for every tool, with the content that was pasted", async () => {
    const texts = ['{"a":1}', TOKEN, "SGVsbG8gV29ybGQ=", "a%20b%21", "1700000000", "#0066cc", "*/5 * * * *", "/^\\d$/"];
    const text = [...texts, "https://a.example/%20", "two\nlines"].map((x) => held(judgeText(x, [])));
    const image = held(await judgeFiles([file(Uint8Array.from(PNG))]));
    for (const one of [...text, image])
      for (const tool of one.tools) {
        const content =
          one.stored.kind === "text" ? { kind: "text" as const } : { kind: "image" as const, mime: one.stored.mime };
        expect(resolveTool(content, tool), tool).not.toBeNull();
        expect(resolveTool(content, tool)?.tool, tool).toBe(toolIdOf(tool));
        expect(routeOf(tool), tool).toBeDefined();
        expect(findTool(toolIdOf(tool)), tool).toBeDefined();
        expect(toolLabel(one, tool, finder), tool).not.toBe(tool);
        expect(forTool(one, tool)).toEqual({ ...one.stored, tool });
      }
    expect(image.tools.map((tool) => toolLabel(image, tool, finder))).toEqual([
      "Make a photo smaller",
      "Copy the text from a picture",
      "Convert an image",
      findTool("datauri")?.name,
      "Remove background",
    ]);
  });

  it("describes text by kind and length only: it can be a password", () => {
    const secret = held(judgeText(`secretword\n${"x".repeat(1200)}`, []));
    expect(describeHeld(secret, t, "en")).toBe("popupPastedText · popupCharacters(1,211)");
    expect(describeHeld(held(judgeText('{"secretword":1}', [])), t, "en")).toBe(
      "popupPastedText · JSON · popupCharacters(16)",
    );
    expect(describeHeld(held(judgeText("#0066cc", [])), t, "en")).toBe(
      "popupPastedText · popupColor · popupCharacters(7)",
    );
  });

  it("describes an image by type and size", async () => {
    const image = (length: number) => {
      const bytes = new Uint8Array(length);
      bytes.set(PNG);
      return judgeFiles([file(bytes)]).then(held);
    };
    expect(describeHeld(await image(20), t, "en")).toBe("popupPastedImage · PNG · 1 kB");
    expect(describeHeld(await image(345_678), t, "en")).toBe("popupPastedImage · PNG · 346 kB");
    expect(describeHeld(await image(1_240_000), t, "de")).toBe("popupPastedImage · PNG · 1,2 MB");
  });
});

describe("the popup bundle", () => {
  it("has only our own code: no Angular and no other library", async () => {
    const { metafile } = await build({
      entryPoints: [fileURLToPath(new URL("../src/popup/popup.ts", import.meta.url))],
      bundle: true,
      write: false,
      metafile: true,
      format: "esm",
      logLevel: "silent",
    });
    const inputs = Object.keys(metafile.inputs);
    expect(inputs.some((path) => path.endsWith("pasted-text.ts"))).toBe(true);
    expect(inputs.filter((path) => path.includes("node_modules"))).toEqual([]);
  });
});
