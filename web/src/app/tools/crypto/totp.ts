/**
 * One-time codes (TOTP, RFC 6238, built on HOTP, RFC 4226) with WebCrypto HMAC.
 * Pure logic: no Angular, no DOM. Error messages never contain the secret or any part of it.
 */

export class TotpError extends Error {}

export type TotpAlgorithm = 'SHA-1' | 'SHA-256' | 'SHA-512';
export const TOTP_ALGORITHMS: readonly TotpAlgorithm[] = ['SHA-1', 'SHA-256', 'SHA-512'];
export const TOTP_DIGITS: readonly number[] = [6, 7, 8];
export const MIN_PERIOD = 15;
export const MAX_PERIOD = 120;
export const MAX_OFFSET = 86_400;
const MAX_INPUT = 2048;

export interface TotpOptions {
  algorithm: TotpAlgorithm;
  digits: number;
  period: number;
}
export const DEFAULT_OPTIONS: Readonly<TotpOptions> = { algorithm: 'SHA-1', digits: 6, period: 30 };

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** Strict RFC 4648 Base32: case-insensitive, spaces and hyphens ignored, padding optional. */
export function base32Decode(input: string): Uint8Array {
  if (input.length > MAX_INPUT) throw new TotpError('That secret is too long.');
  let s = input.replace(/[\s-]+/g, '').toUpperCase();
  const pad = /=*$/.exec(s)![0].length;
  if (pad > 6) throw new TotpError('The secret has too much "=" padding.');
  s = s.slice(0, s.length - pad);
  if (s === '') throw new TotpError('Enter a secret.');
  if (pad > 0 && (s.length + pad) % 8 !== 0) throw new TotpError('The "=" padding does not fit the length of the secret.');
  if (/=/.test(s)) throw new TotpError('The "=" padding may only be at the end of the secret.');
  if (/[^A-Z2-7]/.test(s)) throw new TotpError('The secret may only contain the letters A-Z and the digits 2-7 (Base32).');
  if ([1, 3, 6].includes(s.length % 8)) throw new TotpError('The secret has an impossible length for Base32. A character may be missing.');
  const out = new Uint8Array(Math.floor((s.length * 5) / 8));
  let bits = 0, value = 0, n = 0;
  for (const c of s) {
    value = (value << 5) | ALPHABET.indexOf(c);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out[n++] = (value >>> bits) & 0xff;
      value &= (1 << bits) - 1;
    }
  }
  return out;
}

export function base32Encode(bytes: Uint8Array): string {
  let out = '', bits = 0, value = 0;
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += ALPHABET[(value >>> bits) & 31];
    }
    value &= (1 << bits) - 1;
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

/** A new random 160-bit secret (the size RFC 4226 recommends), as Base32. */
export function randomSecret(): string {
  return base32Encode(crypto.getRandomValues(new Uint8Array(20)));
}

/** RFC 4226 HOTP. `counter` is a non-negative integer below 2^53. */
export async function hotp(key: Uint8Array, counter: number, algorithm: TotpAlgorithm, digits: number): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new TotpError('Codes need a secure connection. Open Morph over https (or on localhost) and try again.');
  if (!Number.isSafeInteger(counter) || counter < 0) throw new TotpError('The time is out of range.');
  const msg = new Uint8Array(8);
  new DataView(msg.buffer).setUint32(0, Math.floor(counter / 2 ** 32));
  new DataView(msg.buffer).setUint32(4, counter % 2 ** 32);
  const k = await crypto.subtle.importKey('raw', key as BufferSource, { name: 'HMAC', hash: algorithm }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', k, msg));
  const o = mac[mac.length - 1] & 0x0f;
  const bin = ((mac[o] & 0x7f) << 24) | (mac[o + 1] << 16) | (mac[o + 2] << 8) | mac[o + 3];
  return String(bin % 10 ** digits).padStart(digits, '0');
}

export function checkOptions(o: TotpOptions): void {
  if (!TOTP_ALGORITHMS.includes(o.algorithm)) throw new TotpError('Choose SHA-1, SHA-256 or SHA-512.');
  if (!TOTP_DIGITS.includes(o.digits)) throw new TotpError('Codes have 6, 7 or 8 digits.');
  if (!Number.isInteger(o.period) || o.period < MIN_PERIOD || o.period > MAX_PERIOD) throw new TotpError('The period must be a whole number from 15 to 120 seconds.');
}

/** Seconds since 1970 as the code sees them: the clock plus the drift to test. */
export function effectiveSeconds(nowMs: number, offsetSeconds: number): number {
  return nowMs / 1000 + offsetSeconds;
}

/** The time step number T = floor(t / period). */
export function counterAt(nowMs: number, offsetSeconds: number, period: number): number {
  return Math.floor(effectiveSeconds(nowMs, offsetSeconds) / period);
}

/** Milliseconds until the code changes (always 1..period*1000, never 0). */
export function msLeft(nowMs: number, offsetSeconds: number, period: number): number {
  const ms = Math.round(effectiveSeconds(nowMs, offsetSeconds) * 1000);
  const p = period * 1000;
  return p - (((ms % p) + p) % p);
}

export interface CodePair {
  current: string;
  next: string;
}

export async function codesAt(key: Uint8Array, nowMs: number, offsetSeconds: number, o: TotpOptions): Promise<CodePair> {
  checkOptions(o);
  const t = counterAt(nowMs, offsetSeconds, o.period);
  const [current, next] = await Promise.all([hotp(key, t, o.algorithm, o.digits), hotp(key, t + 1, o.algorithm, o.digits)]);
  return { current, next };
}

/** "123456" -> "123 456", for reading aloud and typing. */
export function groupCode(code: string): string {
  const h = Math.ceil(code.length / 2);
  return `${code.slice(0, h)} ${code.slice(h)}`;
}

export interface OtpauthInfo extends TotpOptions {
  secret: string;
  issuer: string;
  account: string;
}

export function isOtpauth(text: string): boolean {
  return /^\s*otpauth:\/\//i.test(text);
}

function algorithmOf(v: string): TotpAlgorithm {
  const a = v.trim().toUpperCase().replace(/^SHA-?/, 'SHA-');
  if (a === 'SHA-1' || a === 'SHA-256' || a === 'SHA-512') return a;
  throw new TotpError('The link names an algorithm that is not supported. Use SHA1, SHA256 or SHA512.');
}

function wholeNumber(v: string, what: 'digits' | 'period'): number {
  if (!/^\d{1,4}$/.test(v.trim())) throw new TotpError(what === 'digits' ? 'The link has an invalid number of digits.' : 'The link has an invalid period.');
  return Number(v.trim());
}

function decode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    throw new TotpError('The link has broken percent-encoding (a % that is not followed by two hex digits).');
  }
}

/** Query parameters, split by hand: a literal "+" stays a "+" (URLSearchParams would turn it into a space). Duplicates are an error. */
function queryParams(q: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const part of q.split('&')) {
    if (part === '') continue;
    const eq = part.indexOf('=');
    const name = decode(eq < 0 ? part : part.slice(0, eq)).toLowerCase();
    const value = eq < 0 ? '' : decode(part.slice(eq + 1));
    if (out.has(name) && ['secret', 'issuer', 'algorithm', 'digits', 'period'].includes(name)) {
      throw new TotpError('The link repeats a parameter (secret, issuer, algorithm, digits or period). Keep only one of each.');
    }
    out.set(name, value);
  }
  return out;
}

/** Splits the raw label at the first literal colon (or, if there is none, the first %3A), then decodes each part. */
function splitLabel(raw: string): { issuer: string; account: string } {
  let i = raw.indexOf(':'), skip = 1;
  if (i < 0) {
    i = raw.search(/%3a/i);
    skip = 3;
  }
  if (i < 0) return { issuer: '', account: decode(raw).trim() };
  return { issuer: decode(raw.slice(0, i)).trim(), account: decode(raw.slice(i + skip)).trim() };
}

/**
 * Parses otpauth://totp/Issuer:account?secret=...&issuer=...&algorithm=...&digits=...&period=...
 * The secret must be valid Base32. Non-zero trailing bits are accepted on purpose: some generators
 * pad the last character that way and refusing them would reject working secrets.
 */
export function parseOtpauth(uri: string): OtpauthInfo {
  const text = uri.trim();
  if (text.length > MAX_INPUT) throw new TotpError('That link is too long.');
  const m = /^otpauth:\/\/([^/?#]*)\/?([^?#]*)(?:\?([^#]*))?(?:#.*)?$/i.exec(text);
  if (!m) throw new TotpError('This is not an otpauth:// link.');
  const type = m[1].toLowerCase();
  if (type === 'hotp') throw new TotpError('This link is for counter-based codes (HOTP). Only time-based codes (TOTP) are supported.');
  if (type !== 'totp') throw new TotpError('This is not a time-based (totp) otpauth link.');
  let { issuer, account } = splitLabel(m[2]);
  const params = queryParams(m[3] ?? '');
  const secret = params.get('secret');
  if (secret === undefined || secret.trim() === '') throw new TotpError('The link has no secret parameter.');
  base32Decode(secret); // validates
  const issuerParam = params.get('issuer')?.trim();
  if (issuerParam) issuer = issuerParam; // the parameter wins over the label prefix
  const alg = params.get('algorithm');
  const dig = params.get('digits');
  const per = params.get('period');
  const info: OtpauthInfo = {
    secret: secret.replace(/[\s-]+/g, '').toUpperCase(),
    issuer,
    account,
    algorithm: !alg ? DEFAULT_OPTIONS.algorithm : algorithmOf(alg),
    digits: !dig ? DEFAULT_OPTIONS.digits : wholeNumber(dig, 'digits'),
    period: !per ? DEFAULT_OPTIONS.period : wholeNumber(per, 'period'),
  };
  if (!TOTP_DIGITS.includes(info.digits)) throw new TotpError('The link has an invalid number of digits.');
  if (info.period < MIN_PERIOD || info.period > MAX_PERIOD) throw new TotpError('The link has a period outside 15 to 120 seconds.');
  return info;
}

export function buildOtpauth(i: { secret: string; issuer: string; account: string } & TotpOptions): string {
  const issuer = i.issuer.trim(), account = i.account.trim() || 'account';
  const label = issuer ? `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}` : encodeURIComponent(account);
  const q = [`secret=${i.secret.replace(/[\s-=]+/g, '').toUpperCase()}`];
  if (issuer) q.push(`issuer=${encodeURIComponent(issuer)}`);
  q.push(`algorithm=${i.algorithm.replace('-', '')}`, `digits=${i.digits}`, `period=${i.period}`);
  return `otpauth://totp/${label}?${q.join('&')}`;
}

/** The link with the secret replaced by dots, for showing while the secret is hidden. */
export function maskOtpauth(link: string): string {
  return link.replace(/([?&]secret=)[^&]*/i, '$1\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022');
}

/** Identifies the exact inputs a code pair belongs to; codes are shown only while this matches the current inputs. */
export function codeKey(secret: string, o: TotpOptions, step: number, offset: number): string {
  return JSON.stringify([secret, o.algorithm, o.digits, o.period, step, offset]);
}

/** Runs a copy action. Never rejects: returns whether it worked. */
export async function tryCopy(copy: () => Promise<void>): Promise<boolean> {
  try {
    await copy();
    return true;
  } catch {
    return false;
  }
}
