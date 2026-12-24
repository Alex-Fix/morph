import type { PDFFont, PDFOperator } from 'pdf-lib';

type PdfLib = Pick<typeof import('pdf-lib'), 'PDFHexString' | 'PDFOperator' | 'PDFOperatorNames' | 'setTextRise'>;

/** Whether a text has signs that sit on the letter before them (Hebrew points, stress marks) and so needs `showMarked`. */
export const hasMarks = (text: string) => /\p{M}/u.test(text);

const POINTS = /[\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7]{2,}/g;
/** Shin and sin dot, dagesh, rafe, holam. The rest keeps its order after them. */
const FIRST = ['\u05c1', '\u05c2', '\u05bc', '\u05bf', '\u05b9'];
const rank = (point: string) => { const i = FIRST.indexOf(point); return i < 0 ? FIRST.length : i; };

/**
 * The points of each Hebrew letter in the order in which fonts expect them (that of HarfBuzz). Unicode puts the vowels first, but
 * Liberation has a letter with its dot as one glyph and finds it only when the dot comes right after the letter; it has no place for a loose dot.
 */
export const orderPoints = (text: string) => text.replace(POINTS, (m) => Array.from(m).sort((a, b) => rank(a) - rank(b)).join(''));

interface Position { xOffset: number; yOffset: number }
interface FontkitFont { unitsPerEm: number; layout(text: string, features: Record<string, boolean>): { glyphs: readonly { codePoints: number[] }[]; positions: readonly Position[] } }

/** Letters without marks, or one letter with its marks. */
const PARTS = /\P{M}+(?!\p{M})|\P{M}?\p{M}+/gu;
const HEBREW = /\p{Script=Hebrew}/u;
/** fontkit looks up the places of marks for one alphabet at a time, that of the first letter. Hebrew must stay whole, because fontkit turns it around. */
const parts = (text: string): readonly string[] => (HEBREW.test(text) ? [text] : text.match(PARTS) ?? []);

/** Where each glyph of `text` belongs, away from where it would be drawn (in units of the font). */
function positions(font: FontkitFont, text: string, glyphs: number): readonly Position[] {
  let at: readonly Position[] = [];
  try {
    const run = font.layout(text, { liga: false, clig: false, kern: false }); // no kerning: the widths in the PDF are without it
    at = run.positions;
    // Hebrew is in the PDF from left to right, and programs turn it around when they copy it. So a letter that is one glyph with its dot
    // has the dot first in the list of what to copy (pdf-lib writes `codePoints` into it).
    for (const { codePoints } of run.glyphs) if (codePoints.length > 1 && /^[\u05d0-\u05ea]/.test(String.fromCodePoint(codePoints[0]))) codePoints.reverse();
  } catch { /* fontkit fails on some pairs, like B with an ogonek in Liberation Mono */ }
  return at.length === glyphs ? at : Array.from({ length: glyphs }, () => ({ xOffset: 0, yOffset: 0 }));
}

/**
 * Shows a text with its marks where the font wants them, as wide as without. `pdf-lib` only writes the glyphs one after the other, and
 * leaves the marks at the edge of their letter. For use between `beginText` and `endText`; needs a font of `embedLiberation`.
 */
export function showMarked(font: PDFFont, text: string, size: number, lib: PdfLib): PDFOperator[] {
  // pdf-lib does not give out the font it embeds, and reading the file a second time would take as much memory again.
  const { font: file } = (font as unknown as { embedder: { font: FontkitFont } }).embedder;
  const out: PDFOperator[] = [];
  let line: (number | string)[] = []; // glyphs, and how far to go back before the next one
  let rise = 0;
  const flush = () => {
    if (line.length) out.push(lib.PDFOperator.of(lib.PDFOperatorNames.ShowTextAdjusted, [font.doc.context.obj(line.map((x) => (typeof x === 'number' ? x : lib.PDFHexString.of(x))))]));
    line = [];
  };
  const back = (units: number) => { if (units) line.push(Math.round((units * 1e5) / file.unitsPerEm) / 100); };
  for (const part of parts(orderPoints(text))) {
    const codes = font.encodeText(part).asString().match(/.{4}/g) ?? [];
    const at = positions(file, part, codes.length);
    codes.forEach((code, i) => {
      const { xOffset, yOffset } = at[i];
      if (yOffset !== rise) {
        flush();
        out.push(lib.setTextRise((yOffset / file.unitsPerEm) * size));
        rise = yOffset;
      }
      back(-xOffset);
      line.push(code);
      back(xOffset);
    });
  }
  flush();
  if (rise) out.push(lib.setTextRise(0));
  return out;
}
