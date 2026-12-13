export class ChecksumError extends Error {}

export type ShaName = 'SHA-1' | 'SHA-256' | 'SHA-384' | 'SHA-512';
const BY_LENGTH: Record<number, ShaName> = { 40: 'SHA-1', 64: 'SHA-256', 96: 'SHA-384', 128: 'SHA-512' };

/**
 * Accepts what people paste: "sha256:ABC…", "abc…  file.iso" (sha256sum output), spaces or colons between bytes.
 * Returns lower-case hex.
 */
export function cleanExpected(text: string): string {
  let t = text.trim();
  if (t === '') throw new ChecksumError('Paste the checksum you expect.');
  const bsd = /=\s*([0-9a-f]+)\s*$/i.exec(t); // "SHA256 (file) = HEX"
  if (bsd && /^\w[\w-]*\s*\(/.test(t)) t = bsd[1];
  else if (/^([0-9a-f]{2}\s+)+[0-9a-f]{2}$/i.test(t)) t = t.replace(/\s+/g, ''); // bytes separated by spaces
  else t = t.split(/\s+/)[0].replace(/^(sha-?\d+|md5)[:=]/i, '');
  if (t.includes(':') && /^[0-9a-f]{2}(:[0-9a-f]{2})+$/i.test(t)) t = t.replace(/:/g, '');
  if (!/^[0-9a-f]+$/i.test(t)) throw new ChecksumError('A checksum has only the digits 0-9 and letters a-f.');
  return t.toLowerCase();
}

export function algorithmFor(hex: string): ShaName {
  const a = BY_LENGTH[hex.length];
  if (a) return a;
  if (hex.length === 32) throw new ChecksumError('That looks like an MD5 checksum. MD5 is broken and not available here; ask for a SHA-256 checksum instead.');
  throw new ChecksumError(`A checksum of ${hex.length} characters is not SHA-1, SHA-256, SHA-384 or SHA-512 (40, 64, 96 or 128 characters).`);
}

export function sameHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
