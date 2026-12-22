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

export interface TextResponse {
  ok: true;
  v: 1;
  kind: "text";
  text: string;
  tool?: string;
  source?: Source;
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
