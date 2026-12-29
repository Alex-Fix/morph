// What was pasted into the popup and what can be done with it. The rules for text are those of the website's Ctrl+K
// (web core/palette/pasted-text.ts, imported as it is). Pure; the page is popup.ts. The content stays in the popup's
// memory: only a tool that the person chooses writes it to the one-time store.
import { resolveTool, textToolName } from "../../../web/src/app/core/extension/tool-map.ts";
import { onlyNames, readPasted, type PastedKind } from "../../../web/src/app/core/palette/pasted-text.ts";
import { JOBS } from "../../../web/src/app/core/search/jobs.ts";
import type { Finder } from "../finder.ts";
import { buildImagePayload, buildTextPayload, entered, type Stored } from "../payload.ts";
import { MAX_IMAGE_BYTES } from "../protocol.ts";
import { toolIdOf } from "../tools.ts";

type StoredText = Extract<Stored, { kind: "text" }>;
type StoredImage = Extract<Stored, { kind: "image" }>;

/** Pasted content that waits for a tool. `tools` are names for Morph (protocol.md), best first. */
export interface Held {
  stored: StoredText | StoredImage;
  looksLike: PastedKind;
  tools: readonly string[];
}

/** `type`: goes into the search box as usual. `problem`: the message that says why nothing is held. */
export type Pasted = { do: "nothing" } | { do: "type"; text: string } | { do: "hold"; held: Held } | Problem;
interface Problem {
  do: "problem";
  message: "popupTextTooLong" | "popupImageTooLarge" | "popupPasteUnsupported";
}

type PastedFile = Pick<File, "name" | "size" | "arrayBuffer">;

const problem = (message: Problem["message"]): Problem => ({ do: "problem", message });

/** The image tools with a name in the protocol, everyday ones first. Morph's own rules say which take the type. */
const IMAGE_TOOLS = ["photo", "ocr", "image", "datauri", "bgremove"] as const;
/** What these two do with a picture says more than their name, which is the same tool. */
const IMAGE_JOBS: Readonly<Record<string, string>> = { photo: "photo-resize", ocr: "photo-ocr" };

/** Other text wins over a file: a copy from a spreadsheet has a picture of the cells as well. Undefined: look at the files. */
export function judgeText(text: string, files: readonly { name: string }[]): Pasted | undefined {
  if (text.trim() === "" || onlyNames(text, files)) return files.length > 0 ? undefined : { do: "nothing" };
  const read = readPasted(text);
  if (read.do === "too-long") return problem("popupTextTooLong");
  if (read.do === "type") return { do: "type", text: text.trim() };
  const stored = entered(buildTextPayload(read.text, {}));
  // Fewer characters than Morph's limit can still be more bytes than a hand-over takes.
  if (stored.kind !== "text") return problem("popupTextTooLong");
  return { do: "hold", held: { stored, looksLike: read.kind, tools: read.targets.map(textToolName) } };
}

/** One image, checked by its size before it is read and by its first bytes after that. */
export async function judgeFiles(files: readonly PastedFile[]): Promise<Pasted> {
  const [file] = files;
  if (file === undefined || files.length > 1) return problem("popupPasteUnsupported");
  if (file.size > MAX_IMAGE_BYTES) return problem("popupImageTooLarge");
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const stored = entered(buildImagePayload(bytes, "", {}, file.name === "" ? undefined : file.name));
    if (stored.kind !== "image") return problem("popupPasteUnsupported");
    const image = { kind: "image", mime: stored.mime, name: "image" } as const;
    const tools = IMAGE_TOOLS.filter((name) => resolveTool(image, name) !== null);
    return { do: "hold", held: { stored, looksLike: null, tools } };
  } catch {
    return problem("popupPasteUnsupported");
  }
}

/** The content for a chosen tool, as the one-time store keeps it. */
export const forTool = (held: Held, tool: string): Stored => ({ ...held.stored, tool });

export function toolLabel(held: Held, tool: string, finder: Finder): string {
  const id = held.stored.kind === "image" ? IMAGE_JOBS[tool] : undefined;
  const job = JOBS.find((x) => x.id === id);
  return job === undefined ? finder.toolName(toolIdOf(tool)) : finder.label({ kind: "job", job });
}

const KINDS: Readonly<Record<Exclude<PastedKind, null>, string>> = {
  json: "JSON",
  jwt: "JWT",
  base64: "Base64",
  csv: "CSV",
  xml: "XML",
  link: "popupLink",
  urlencoded: "popupUrlEncoded",
  timestamp: "popupTimestamp",
  color: "popupColor",
  cron: "popupCron",
  regex: "popupRegex",
  units: "", // goes into the box (readPasted)
};

/** "Pasted text · JSON · Characters: 41" or "Pasted image · PNG · 1.2 MB". Never the text itself: it can be a password. */
export function describeHeld(
  { stored, looksLike }: Held,
  t: (key: string, substitution?: string) => string,
  lang: string,
): string {
  if (stored.kind === "image") {
    const small = stored.bytes.byteLength < 1_000_000;
    const size = new Intl.NumberFormat(lang, {
      style: "unit",
      unit: small ? "kilobyte" : "megabyte",
      maximumFractionDigits: small ? 0 : 1,
    }).format(Math.max(stored.bytes.byteLength / (small ? 1_000 : 1_000_000), 1));
    return [t("popupPastedImage"), stored.mime.slice("image/".length).toUpperCase(), size].join(" · ");
  }
  const kind = looksLike === null ? "" : KINDS[looksLike];
  const name = kind.startsWith("popup") ? t(kind) : kind;
  const count = t("popupCharacters", new Intl.NumberFormat(lang).format(stored.text.length));
  return [t("popupPastedText"), name, count].filter((part) => part !== "").join(" · ");
}
