/**
 * Which characters a form field can take, and what is drawn for a value. Pure: shared by the page and the worker.
 * Text that WinAnsi has is drawn with Helvetica, any other with Liberation Sans.
 */

/** The characters above 0x7E that the standard fonts' WinAnsi encoding has (0x80 to 0x9F, without the five holes). */
const WIN_ANSI_EXTRA = new Set<number>([
  0x20ac, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039, 0x0152, 0x017d,
  0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, 0x017e, 0x0178,
]);

export function isWinAnsi(cp: number): boolean {
  return (cp >= 0x20 && cp <= 0x7e) || (cp >= 0xa0 && cp <= 0xff) || WIN_ANSI_EXTRA.has(cp);
}

/**
 * The characters of LiberationSans-Regular.ttf 2.1.5 (ranges of hexadecimal code points), so that the page can check while typing
 * without loading the font. Left out: right-to-left letters and characters with nothing to see. A test compares it with the file.
 */
const LIBERATION = `
20-7e a0-ac ae-34e 350-36f 374-375 37a-37e 384-38a 38c 38e-3a1 3a3-3ce 3d0-513 51a-51d 1d00-1dca 1dfe-1e9b 1e9e 1ea0-1ef9 1f00-1f15 1f18-1f1d
1f20-1f45 1f48-1f4d 1f50-1f57 1f59 1f5b 1f5d 1f5f-1f7d 1f80-1fb4 1fb6-1fc4 1fc6-1fd3 1fd6-1fdb 1fdd-1fef 1ff2-1ff4 1ff6-1ffe 2000-200a 2010 2012-2022
2026 202f-2030 2032-2034 2039-203a 203c 203e 2044 205e 2074-2079 207f-2089 2090-2094 20a0-20b5 20bf 20f0 2105 2113 2116-2117 2122 2126 212e 214d-214e
2153-2154 215b-215e 2184 2190-2195 21a8 21d4 2202 2206 220f 2211-2212 2215 2219-221a 221e-221f 2229 222b 2248 2260-2262 2264-2265 2302 2310 2320-2321
2500 2502 250c 2510 2514 2518 251c 2524 252c 2534 253c 2550-256c 2580 2584 2588 258c 2590-2593 25a0-25a1 25aa-25ac 25b2 25ba 25bc 25c4 25ca-25cc
25cf-25d9 25e6 263a-263c 263f-2647 2660 2663 2665-2666 2669-266c 266f 2c60-2c6d 2c71-2c77 2e17 a717-a721 a788-a78c fb01-fb02 fe20-fe23`;

let liberation: Set<number> | undefined;
function inLiberation(cp: number): boolean {
  if (!liberation) {
    liberation = new Set();
    for (const range of LIBERATION.trim().split(/\s+/)) {
      const [from, to = from] = range.split('-').map((x) => parseInt(x, 16));
      for (let c = from; c <= to; c++) liberation.add(c);
    }
  }
  return liberation.has(cp);
}

export const canFill = (cp: number) => isWinAnsi(cp) || inLiberation(cp);

/** Whether a drawn text (see `drawnText`) has letters that Helvetica lacks. */
export function needsLiberation(text: string): boolean {
  for (const ch of text) if (ch !== '\n' && !isWinAnsi(ch.codePointAt(0)!)) return true;
  return false;
}

/**
 * The distinct characters of `text` that cannot be drawn (Hebrew, Arabic, Asian scripts, emoji, tabs...). Letters are looked at as
 * they are drawn, together with their accents. New lines are fine only when `multiline`. Emoji and other pairs count as one character.
 */
export function unencodableChars(text: string, multiline: boolean): string[] {
  const bad = new Set<string>();
  for (const ch of text.normalize('NFC')) {
    const cp = ch.codePointAt(0)!;
    if (multiline && (cp === 0x0a || cp === 0x0d)) continue;
    if (!canFill(cp)) bad.add(ch);
  }
  return [...bad];
}

/** What is drawn for a value from the file or the user: letters with their accents as one, no invisible characters, `\n` for every line break. */
export const drawnText = (text: string) =>
  text.normalize('NFC').replace(/\r\n?|[\f\v]/g, '\n').replace(/[\t\u0085\u2028\u2029]/g, '    ').replace(/[\u0000-\u0009\u000b-\u001f\u007f]|\p{Default_Ignorable_Code_Point}/gu, '');

/** Printable form of the characters for a message: characters with nothing to see get their code. */
export function describeChars(chars: string[], max = 8): string {
  const shown = chars.slice(0, max).map((c) => (/^(?:\p{C}|\p{Z}|\p{Default_Ignorable_Code_Point})$/u.test(c) ? `U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}` : c));
  return shown.join(', ') + (chars.length > max ? ', …' : '');
}
