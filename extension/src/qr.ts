// "QR code of this page" and "QR code of this link": the address goes to Morph's QR tool as ordinary text through the
// one-time handoff. Pure code. Nothing is stripped from the address (it is only put in the URL parser's own form, which
// the browser's addresses already are); it is checked, and refused when it is not a web address or is far too long.
import { buildTextPayload, errorPayload, type Context, type Stored } from "./payload.ts";

/** The tool name sent to Morph (protocol.md; Morph's tool-map accepts it for text). */
export const QR_TOOL = "qr";
/** Only web addresses: chrome://, file://, about:, data:, javascript:, blob: and extension pages are never sent. */
export const WEB_PATTERNS: readonly string[] = ["http://*/*", "https://*/*"];
/**
 * The longest address passed on, in characters. A QR code holds about 2,900 bytes, so a longer one only gets Morph's
 * "too long for a QR code" message; the cap keeps a huge address (a page that puts a document in its address) out of
 * the handoff. An address over the cap is refused, never cut.
 */
export const MAX_QR_ADDRESS = 8192;

/** True for an http(s) address within the cap. */
export function isQrAddress(address: unknown): address is string {
  if (typeof address !== "string" || address === "" || address.length > MAX_QR_ADDRESS) return false;
  try {
    const url = new URL(address);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/** The payload for the QR tool, or the "unsupported" failure (Morph: "There was nothing Morph can open") for an address that is not sent (it names no tool, so nothing is remembered). */
export function buildQrPayload(address: string | undefined, via: "page" | "link", ctx: Context): Stored {
  if (!isQrAddress(address)) return errorPayload("unsupported", { ...ctx, tool: undefined });
  // The parser's own form (what the browser already reports for a page or link, so normally the same string).
  const stored = buildTextPayload(new URL(address).href, ctx);
  return stored.kind === "text" ? { ...stored, via } : stored;
}
