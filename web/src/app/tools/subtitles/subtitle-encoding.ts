/** Turns the bytes of a subtitle file into text. Pure apart from TextDecoder. */
export interface Decoded {
  text: string;
  /** The encoding used (a TextDecoder label). */
  encoding: string;
  /** True when the bytes were not valid UTF-8 and no BOM said otherwise, so the encoding is a guess the person may change. */
  guessed: boolean;
  /** Characters that could not be read (shown as U+FFFD). */
  badChars: number;
}

/** The code pages offered when automatic detection is not right. */
export const FALLBACK_ENCODINGS: readonly { label: string; name: string }[] = [
  { label: 'windows-1252', name: 'Western European (windows-1252)' },
  { label: 'windows-1251', name: 'Cyrillic (windows-1251)' },
  { label: 'windows-1250', name: 'Central European (windows-1250)' },
  { label: 'windows-1254', name: 'Turkish (windows-1254)' },
  { label: 'utf-8', name: 'UTF-8' },
  { label: 'utf-16le', name: 'UTF-16 LE' },
  { label: 'utf-16be', name: 'UTF-16 BE' },
];

const countBad = (s: string) => { let n = 0; for (let i = s.indexOf('\uFFFD'); i >= 0; i = s.indexOf('\uFFFD', i + 1)) n++; return n; };

function bomOf(b: Uint8Array): { label: string; skip: number } | null {
  if (b.length >= 3 && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return { label: 'utf-8', skip: 3 };
  if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) return { label: 'utf-16le', skip: 2 };
  if (b.length >= 2 && b[0] === 0xfe && b[1] === 0xff) return { label: 'utf-16be', skip: 2 };
  return null;
}

/** UTF-16 without a BOM: ASCII text has a zero byte in every other position. */
function bareUtf16(b: Uint8Array): 'utf-16le' | 'utf-16be' | null {
  const n = Math.min(b.length, 4096) & ~1;
  if (n < 8) return null;
  let even = 0;
  let odd = 0;
  for (let i = 0; i < n; i += 2) { if (b[i] === 0) even++; if (b[i + 1] === 0) odd++; }
  const half = n / 2;
  if (odd > half * 0.4 && even === 0) return 'utf-16le';
  if (even > half * 0.4 && odd === 0) return 'utf-16be';
  return null;
}

function run(bytes: Uint8Array, label: string, fatal: boolean): string | null {
  try {
    return new TextDecoder(label, { fatal, ignoreBOM: false }).decode(bytes);
  } catch {
    return null;
  }
}

/**
 * Decodes bytes. Without `forced`: a BOM wins (UTF-8, UTF-16), then valid UTF-8, then UTF-16 without BOM,
 * then windows-1252 as a guess. With `forced` (a label from FALLBACK_ENCODINGS) that encoding is used.
 */
export function decodeSubtitleBytes(bytes: Uint8Array, forced?: string): Decoded {
  const done = (text: string, encoding: string, guessed = false): Decoded => ({ text: text.replace(/^\uFEFF/, ''), encoding, guessed, badChars: countBad(text) });
  const bom = bomOf(bytes);
  if (forced && forced !== 'auto') {
    const body = bom ? bytes.subarray(bom.skip) : bytes;
    const t = run(body, forced, false);
    if (t !== null) return done(t, forced);
  }
  if (bom) {
    const t = run(bytes.subarray(bom.skip), bom.label, false);
    if (t !== null) return done(t, bom.label);
  }
  // UTF-16 text is also valid UTF-8 (the zero bytes are legal), so it has to be recognised before the UTF-8 check.
  const u16 = bareUtf16(bytes);
  if (u16) {
    const t = run(bytes, u16, false);
    if (t !== null) return done(t, u16);
  }
  const u8 = run(bytes, 'utf-8', true);
  if (u8 !== null) return done(u8, 'utf-8');
  return done(run(bytes, 'windows-1252', false) ?? new TextDecoder().decode(bytes), 'windows-1252', true);
}
