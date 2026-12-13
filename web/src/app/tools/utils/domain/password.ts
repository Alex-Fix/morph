export interface PasswordOptions {
  length: number;
  lower: boolean;
  upper: boolean;
  digits: boolean;
  symbols: boolean;
  /** Leave out characters that look alike: l 1 I O 0 o. */
  noLookalikes: boolean;
}

export class PasswordError extends Error {}

export const MIN_LENGTH = 4;
export const MAX_LENGTH = 128;
const SYMBOLS = '!@#$%^&*()-_=+[]{};:,.?/';
const LOOKALIKES = /[l1IO0o]/g;

type Random = (maxExclusive: number) => number;

/** Uniform random integer in [0, max) using rejection sampling, so there is no modulo bias. */
export function secureInt(max: number): number {
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf);
  while (buf[0] >= limit);
  return buf[0] % max;
}

export function pools(o: PasswordOptions): string[] {
  const clean = (s: string) => (o.noLookalikes ? s.replace(LOOKALIKES, '') : s);
  const out: string[] = [];
  if (o.lower) out.push(clean('abcdefghijklmnopqrstuvwxyz'));
  if (o.upper) out.push(clean('ABCDEFGHIJKLMNOPQRSTUVWXYZ'));
  if (o.digits) out.push(clean('0123456789'));
  if (o.symbols) out.push(SYMBOLS);
  return out;
}

export function generatePassword(o: PasswordOptions, rand: Random = secureInt): string {
  const p = pools(o);
  if (p.length === 0) throw new PasswordError('Choose at least one kind of character.');
  const length = Math.min(MAX_LENGTH, Math.max(MIN_LENGTH, Math.floor(o.length) || MIN_LENGTH));
  if (length < p.length) throw new PasswordError('The password is too short for the chosen character types.');
  const all = p.join('');
  // One from every chosen pool, the rest from all of them, then shuffle (Fisher-Yates).
  const chars = p.map((s) => s[rand(s.length)]);
  while (chars.length < length) chars.push(all[rand(all.length)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export function entropyBits(o: PasswordOptions): number {
  const size = pools(o).join('').length;
  return size === 0 ? 0 : Math.round(Math.min(MAX_LENGTH, Math.max(MIN_LENGTH, Math.floor(o.length) || MIN_LENGTH)) * Math.log2(size));
}

export function strength(bits: number): 'weak' | 'fair' | 'strong' | 'very strong' {
  return bits < 40 ? 'weak' : bits < 60 ? 'fair' : bits < 100 ? 'strong' : 'very strong';
}
