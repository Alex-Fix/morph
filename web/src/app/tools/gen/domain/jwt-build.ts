import { toBase64, utf8 } from '../../hash/domain/hash-format';

export class JwtError extends Error {}

export type JwtAlg = 'HS256' | 'HS384' | 'HS512';
export const JWT_ALGS: readonly JwtAlg[] = ['HS256', 'HS384', 'HS512'];
const HASH: Record<JwtAlg, string> = { HS256: 'SHA-256', HS384: 'SHA-384', HS512: 'SHA-512' };
const MAX_PAYLOAD = 100_000;

export function parsePayload(text: string): Record<string, unknown> {
  if (text.trim() === '') throw new JwtError('Write the payload as a JSON object, for example {"sub": "123"}.');
  if (text.length > MAX_PAYLOAD) throw new JwtError('That payload is too long.');
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch (e) {
    throw new JwtError(`The payload is not valid JSON: ${e instanceof Error ? e.message : 'parse error'}`);
  }
  if (v === null || typeof v !== 'object' || Array.isArray(v)) throw new JwtError('The payload must be a JSON object, like {"sub": "123"}.');
  return v as Record<string, unknown>;
}

/** Adds or replaces one claim and returns tidy JSON. */
export function setClaim(text: string, name: string, value: unknown): string {
  const p = parsePayload(text);
  p[name] = value;
  return JSON.stringify(p, null, 2);
}

export function unixNow(now = Date.now()): number {
  return Math.floor(now / 1000);
}

/** Signs with HMAC. Only HMAC algorithms are offered: "none" tokens are unsafe and RSA/ECDSA need private keys. */
export async function signJwt(payloadText: string, secret: string, alg: JwtAlg): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new JwtError('Signing needs a secure connection. Open Morph over https (or on localhost) and try again.');
  if (!JWT_ALGS.includes(alg)) throw new JwtError('Unsupported algorithm.');
  if (secret === '') throw new JwtError('Enter a secret to sign with.');
  const payload = parsePayload(payloadText);
  const head = toBase64(utf8(JSON.stringify({ alg, typ: 'JWT' })), true);
  const body = toBase64(utf8(JSON.stringify(payload)), true);
  const key = await crypto.subtle.importKey('raw', utf8(secret), { name: 'HMAC', hash: HASH[alg] }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, utf8(`${head}.${body}`)));
  return `${head}.${body}.${toBase64(sig, true)}`;
}
