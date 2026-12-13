export class BaseError extends Error {}

export interface BaseResult { base: number; label: string; value: string }

const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz';
export const MAX_DIGITS = 2000;

/** Parses an integer in the given base. Understands a leading sign and 0x/0b/0o prefixes for matching bases. */
export function parseInt2(text: string, base: number): bigint {
  let s = text.trim().toLowerCase().replace(/[\s_,]/g, '');
  if (s === '') throw new BaseError('Enter a number.');
  let neg = false;
  if (s[0] === '-' || s[0] === '+') { neg = s[0] === '-'; s = s.slice(1); }
  const prefix = { 16: '0x', 2: '0b', 8: '0o' }[base];
  if (prefix && s.startsWith(prefix)) s = s.slice(2);
  if (s === '') throw new BaseError('Enter a number.');
  if (s.length > MAX_DIGITS) throw new BaseError(`That number is too long (limit ${MAX_DIGITS} digits).`);
  let n = 0n;
  const b = BigInt(base);
  for (const ch of s) {
    const d = DIGITS.indexOf(ch);
    if (d < 0 || d >= base) throw new BaseError(`"${ch}" is not a valid digit in base ${base}.`);
    n = n * b + BigInt(d);
  }
  return neg ? -n : n;
}

export function toBase(n: bigint, base: number): string {
  return n.toString(base);
}

export function convertAll(text: string, from: number): BaseResult[] {
  const n = parseInt2(text, from);
  return [
    { base: 2, label: 'Binary (2)', value: toBase(n, 2) },
    { base: 8, label: 'Octal (8)', value: toBase(n, 8) },
    { base: 10, label: 'Decimal (10)', value: toBase(n, 10) },
    { base: 16, label: 'Hex (16)', value: toBase(n, 16).toUpperCase() },
    { base: 36, label: 'Base 36', value: toBase(n, 36) },
  ];
}
