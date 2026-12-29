// The handoff contract with the Morph /open page: docs/design/extension/protocol.md (v1). Pure, no browser APIs.

export const PROTOCOL_VERSION = 1;
/** Text up to 5 MB (UTF-8 bytes), decimal: the same number as Morph (web core/extension/extension-protocol.ts). */
export const MAX_TEXT_BYTES = 5_000_000;
/** Images up to 25 MB decoded, decimal as in Morph (about 33.4 MB as base64, under the 64 MiB message limit). */
export const MAX_IMAGE_BYTES = 25_000_000;
/** A payload lives two minutes, or until it is taken once. */
export const PAYLOAD_TTL_MS = 2 * 60 * 1000;

export const IMAGE_MIMES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif", "image/bmp"] as const;
export type ImageMime = (typeof IMAGE_MIMES)[number];
/** `blocked`: the page cannot be captured (chrome:// pages, the Web Store, other extensions, a refused capture). */
export type FailureReason = "gone" | "too_large" | "unreadable" | "unsupported" | "blocked";

export interface Source {
  host: string;
}

/**
 * `page`, `link`: the text is the address of the page or of a link (QR entries). `entered`: typed or pasted in the
 * extension, so it is not from the page. Morph labels it; an older Morph ignores it.
 */
export type Via = "page" | "link" | "entered";

export interface TextResponse {
  ok: true;
  v: 1;
  kind: "text";
  text: string;
  tool?: string;
  source?: Source;
  /** Present when the selection came from an editable field: the one-time id for `morph.putback`. */
  putback?: { id: string };
  via?: Via;
}

export interface ImageResponse {
  ok: true;
  v: 1;
  kind: "image";
  mime: ImageMime;
  base64: string;
  name?: string;
  tool?: string;
  source?: Source;
  via?: "entered";
}

export interface FailureResponse {
  ok: false;
  v: 1;
  error: FailureReason;
}

export type TakeResponse = TextResponse | ImageResponse | FailureResponse;

export interface TakeRequest {
  v: 1;
  type: "morph.take";
  id: string;
}

/** 128 random bits as base64url: 22 characters. */
export const ID_PATTERN = /^[A-Za-z0-9_-]{22}$/;

export function failure(error: FailureReason): FailureResponse {
  return { ok: false, v: PROTOCOL_VERSION, error };
}

/**
 * Checks an external message. Returns the request, or the failure to answer with: a newer or missing version or an
 * unknown type is `unsupported`; a malformed id can never have been issued, so it is `gone`.
 */
export function parseTakeRequest(message: unknown): TakeRequest | FailureResponse {
  if (typeof message !== "object" || message === null || Array.isArray(message)) return failure("unsupported");
  const { v, type, id } = message as Record<string, unknown>;
  if (v !== PROTOCOL_VERSION || type !== "morph.take") return failure("unsupported");
  if (typeof id !== "string" || !ID_PATTERN.test(id)) return failure("gone");
  return { v: PROTOCOL_VERSION, type: "morph.take", id };
}

export function isFailure(value: TakeRequest | FailureResponse): value is FailureResponse {
  return "ok" in value;
}

/** The put-back lives this long (the record holds no content: a tab, a frame and an expiry time). */
export const PUTBACK_TTL_MS = 30 * 60 * 1000;

/**
 * `gone`: the tab, the frame, the field or the one-time id is no longer there (also an id that was used or expired).
 * `changed`: the field is there, but the text that was selected is not what it was. `inactive`: the page tab is not
 * the one the person is looking at. Nothing was written in any of these cases.
 */
export type PutbackError = "gone" | "changed" | "inactive" | "too_large" | "unsupported";

export interface PutbackRequest {
  v: 1;
  type: "morph.putback";
  id: string;
  text: string;
}

export type PutbackResponse = { ok: true; v: 1 } | { ok: false; v: 1; error: PutbackError };

export function putbackFailure(error: PutbackError): PutbackResponse {
  return { ok: false, v: PROTOCOL_VERSION, error };
}

const encoder = new TextEncoder();

/** Checks a put-back message: the version and type, a well-formed id, and a non-empty text within the text limit. */
export function parsePutbackRequest(message: unknown): PutbackRequest | PutbackResponse {
  if (typeof message !== "object" || message === null || Array.isArray(message)) return putbackFailure("unsupported");
  const { v, type, id, text } = message as Record<string, unknown>;
  if (v !== PROTOCOL_VERSION || type !== "morph.putback") return putbackFailure("unsupported");
  if (typeof id !== "string" || !ID_PATTERN.test(id)) return putbackFailure("gone");
  if (typeof text !== "string" || text === "") return putbackFailure("unsupported");
  if (text.length > MAX_TEXT_BYTES || encoder.encode(text).length > MAX_TEXT_BYTES) return putbackFailure("too_large");
  return { v: PROTOCOL_VERSION, type: "morph.putback", id, text };
}

export function isPutbackRequest(value: PutbackRequest | PutbackResponse): value is PutbackRequest {
  return "type" in value;
}

/** Most tool ids kept per list. Morph's own lists are at most 24 (favourites) and 6 (recent). */
export const MAX_SYNC_IDS = 24;
/** A message with more entries than this in one list is refused as a whole (it cannot come from Morph). */
export const MAX_SYNC_INPUT = 100;

export interface ToolsRequest {
  v: 1;
  type: "morph.tools";
  pinned: string[];
  recent: string[];
}

export type ToolsResponse = { ok: true; v: 1 } | { ok: false; v: 1; error: "unsupported" };

/** The tool ids of a request as received: shape only. Which ids are known tools is decided against the tool list. */
export function parseToolsRequest(message: unknown): ToolsRequest | undefined {
  if (typeof message !== "object" || message === null || Array.isArray(message)) return undefined;
  const { v, type, pinned, recent } = message as Record<string, unknown>;
  if (v !== PROTOCOL_VERSION || type !== "morph.tools") return undefined;
  const lists: string[][] = [];
  for (const list of [pinned, recent]) {
    if (!Array.isArray(list) || list.length > MAX_SYNC_INPUT) return undefined;
    // Anything that is not a plain short id string is dropped, not an error (a newer Morph may know more kinds).
    lists.push(list.filter((id): id is string => typeof id === "string" && /^[a-z0-9-]{1,32}$/.test(id)));
  }
  return { v: PROTOCOL_VERSION, type: "morph.tools", pinned: lists[0] ?? [], recent: lists[1] ?? [] };
}

export const toolsOk: ToolsResponse = { ok: true, v: PROTOCOL_VERSION };
export const toolsUnsupported: ToolsResponse = { ok: false, v: PROTOCOL_VERSION, error: "unsupported" };
