export type IdKind = 'uuid4' | 'uuid7' | 'ulid';
export type RandomBytes = (n: number) => Uint8Array;

export const cryptoBytes: RandomBytes = (n) => crypto.getRandomValues(new Uint8Array(n));

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const dashed = (h: string) => `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;

/** UUID v4 (RFC 9562): 122 random bits. */
export function uuidV4(random: RandomBytes = cryptoBytes): string {
  const b = random(16);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  return dashed(hex(b));
}

/** UUID v7 (RFC 9562): 48-bit Unix millisecond timestamp, then random bits. Sorts by creation time. */
export function uuidV7(nowMs: number = Date.now(), random: RandomBytes = cryptoBytes): string {
  const b = random(16);
  let t = BigInt(Math.floor(nowMs));
  for (let i = 5; i >= 0; i--) {
    b[i] = Number(t & 0xffn);
    t >>= 8n;
  }
  b[6] = (b[6] & 0x0f) | 0x70;
  b[8] = (b[8] & 0x3f) | 0x80;
  return dashed(hex(b));
}

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** ULID: 48-bit millisecond timestamp (10 characters) then 80 random bits (16 characters), Crockford Base32. */
export function ulid(nowMs: number = Date.now(), random: RandomBytes = cryptoBytes): string {
  let t = Math.floor(nowMs);
  let time = '';
  for (let i = 0; i < 10; i++) {
    time = CROCKFORD[t % 32] + time;
    t = Math.floor(t / 32);
  }
  const r = random(10);
  let bits = 0n;
  for (const x of r) bits = (bits << 8n) | BigInt(x);
  let rand = '';
  for (let i = 0; i < 16; i++) {
    rand = CROCKFORD[Number(bits & 31n)] + rand;
    bits >>= 5n;
  }
  return time + rand;
}

export interface IdOptions {
  kind: IdKind;
  count: number;
  uppercase: boolean;
  hyphens: boolean;
}

export const MAX_COUNT = 1000;

export function clampCount(n: number): number {
  return Number.isFinite(n) ? Math.min(MAX_COUNT, Math.max(1, Math.floor(n))) : 1;
}

/** A batch of ids. UUID v7 and ULID in one batch share a clock, so the order of the list is the order they sort in. */
export function generate(o: IdOptions, nowMs: number = Date.now(), random: RandomBytes = cryptoBytes): string[] {
  const out: string[] = [];
  const count = clampCount(o.count);
  for (let i = 0; i < count; i++) {
    let id = o.kind === 'uuid4' ? uuidV4(random) : o.kind === 'uuid7' ? uuidV7(nowMs + i, random) : ulid(nowMs + i, random);
    if (o.kind !== 'ulid' && !o.hyphens) id = id.replaceAll('-', '');
    out.push(o.kind === 'ulid' ? (o.uppercase ? id : id.toLowerCase()) : o.uppercase ? id.toUpperCase() : id);
  }
  return out;
}

/** The creation time inside a UUID v7 or ULID, or null for anything else. */
export function timeOf(id: string): Date | null {
  const s = id.trim();
  const u = s.replaceAll('-', '');
  if (/^[0-9a-f]{32}$/i.test(u) && u[12] === '7') return new Date(parseInt(u.slice(0, 12), 16));
  if (/^[0-9A-HJKMNP-TV-Z]{26}$/i.test(s)) {
    let ms = 0;
    for (const ch of s.slice(0, 10).toUpperCase()) ms = ms * 32 + CROCKFORD.indexOf(ch);
    return new Date(ms);
  }
  return null;
}
