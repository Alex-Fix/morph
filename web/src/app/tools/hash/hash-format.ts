import { ToolError } from '../../core/tool-runner/tool-runner';

export type HashMode = 'hash' | 'base64' | 'url' | 'jwt';
export const HASH_MODES: readonly HashMode[] = ['hash', 'base64', 'url', 'jwt'];
export type CodecDirection = 'encode' | 'decode';

export const HASH_ALGORITHMS = ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512'] as const;
export type HashAlgorithm = (typeof HASH_ALGORITHMS)[number];

export const utf8 = (text: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(text);

export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Standard Base64 with padding. Works on any byte length. */
export function toBase64(bytes: Uint8Array, urlSafe = false): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const b64 = btoa(binary);
  return urlSafe ? b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : b64;
}

/** Accepts standard and URL-safe Base64, with or without padding and whitespace. */
export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const clean = text.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean) || clean.length % 4 === 1) throw new ToolError('This is not valid Base64.', 'invalid_base64');
  const padded = clean.padEnd(Math.ceil(clean.length / 4) * 4, '=');
  try {
    return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
  } catch {
    throw new ToolError('This is not valid Base64.', 'invalid_base64');
  }
}

export function decodeUtf8(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new ToolError('The decoded bytes are not text (UTF-8).', 'not_text');
  }
}

export function encodeUrl(text: string): string {
  return encodeURIComponent(text);
}

export function decodeUrl(text: string): string {
  try {
    return decodeURIComponent(text.replace(/\+/g, ' '));
  } catch {
    throw new ToolError('This is not valid URL encoding.', 'invalid_url_encoding');
  }
}

/** Text transform for the Base64 and URL modes. */
export function transform(mode: 'base64' | 'url', direction: CodecDirection, text: string): string {
  if (mode === 'base64') return direction === 'encode' ? toBase64(utf8(text)) : decodeUtf8(fromBase64(text));
  return direction === 'encode' ? encodeUrl(text) : decodeUrl(text);
}

export interface JwtClaimTime {
  claim: 'iat' | 'nbf' | 'exp';
  at: Date;
}

export interface ParsedJwt {
  header: string;
  payload: string;
  signature: string;
  alg: string | null;
  times: JwtClaimTime[];
  /** True when the exp claim is in the past at `now`. */
  expired: boolean;
}

function decodeJwtPart(part: string, what: string): unknown {
  try {
    return JSON.parse(decodeUtf8(fromBase64(part)));
  } catch {
    throw new ToolError(`The ${what} is not valid Base64URL-encoded JSON.`, 'invalid_jwt');
  }
}

/** Decodes a JWT for reading. It does NOT verify the signature, so never trust the result for security decisions. */
export function parseJwt(token: string, now = new Date()): ParsedJwt {
  const parts = token.trim().replace(/^Bearer\s+/i, '').split('.');
  if (parts.length !== 3 || parts[0] === '' || parts[1] === '') throw new ToolError('A JWT has three parts separated by dots.', 'invalid_jwt');
  const header = decodeJwtPart(parts[0], 'header');
  const payload = decodeJwtPart(parts[1], 'payload');
  const obj = (v: unknown) => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
  const h = obj(header);
  const p = obj(payload);
  if (!h || !p) throw new ToolError('The header and payload must be JSON objects.', 'invalid_jwt');
  const times: JwtClaimTime[] = [];
  for (const claim of ['iat', 'nbf', 'exp'] as const) {
    const v = p[claim];
    if (typeof v === 'number' && Number.isFinite(v)) times.push({ claim, at: new Date(v * 1000) });
  }
  const exp = times.find((t) => t.claim === 'exp');
  return {
    header: JSON.stringify(header, null, 2),
    payload: JSON.stringify(payload, null, 2),
    signature: parts[2],
    alg: typeof h['alg'] === 'string' ? h['alg'] : null,
    times,
    expired: exp ? exp.at.getTime() < now.getTime() : false,
  };
}
