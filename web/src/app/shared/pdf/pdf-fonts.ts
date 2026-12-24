import type { PDFDocument, PDFFont } from 'pdf-lib';
import { FontKey, Measure } from './layout';

/**
 * The fonts that go into the PDFs of Word to PDF and Text to PDF, and into filled PDF forms: Liberation 2.1.5 (SIL Open Font License), served from our own
 * origin in `public/fonts/liberation-2.1.5/` with the licence. `npm run check:assets` compares the files with their checksums.
 */
export const FONTS_VERSION = 'liberation-2.1.5';
export type PdfFamily = 'sans' | 'serif' | 'mono';

const FAMILY: Readonly<Record<PdfFamily, string>> = { sans: 'Sans', serif: 'Serif', mono: 'Mono' };
const STYLE: Readonly<Partial<Record<FontKey, string>>> = { bold: 'Bold', italic: 'Italic', boldItalic: 'BoldItalic' };

/** The file of a font style. Code is always in the font with letters of one width. */
export const fontFile = (family: PdfFamily, key: FontKey) => `Liberation${FAMILY[key === 'code' ? 'mono' : family]}-${STYLE[key] ?? 'Regular'}.ttf`;

export const ALL_FONT_FILES: readonly string[] = (['sans', 'serif', 'mono'] as const).flatMap((family) => (['regular', 'bold', 'italic', 'boldItalic'] as const).map((key) => fontFile(family, key)));

/** Absolute address of the font folder, as a worker needs it (with the slash at the end). */
export const fontsUrl = (base: string) => new URL(`fonts/${FONTS_VERSION}/`, base).href;

/** Lets `embedLiberation` read font files. Call it once for each PDF. */
export async function useFontkit(pdf: PDFDocument): Promise<void> {
  const fontkit = (await import('@pdf-lib/fontkit')).default;
  pdf.registerFontkit(fontkit as unknown as Parameters<typeof pdf.registerFontkit>[0]);
}

/**
 * Without ligatures, a line is as wide as its letters together. Only the letters used go into the file, unless `whole` (for a form that
 * stays editable, where other letters may be typed later). pdf-lib ignores the places of
 * marks (`showMarked` draws them), and fontkit fails on some of them, so it is not asked for them.
 */
export async function embedLiberation(pdf: PDFDocument, bytes: Uint8Array, whole = false): Promise<PDFFont> {
  const font = await pdf.embedFont(bytes, { subset: !whole, features: { liga: false, clig: false, kern: false, mark: false, mkmk: false } });
  // The list of which letter each glyph is (/ToUnicode) is made when the PDF is saved.
  const { embedder } = font as unknown as { embedder: { embedUnicodeCmap(context: CmapContext): unknown } };
  const embed = embedder.embedUnicodeCmap;
  embedder.embedUnicodeCmap = (context) => embed.call(embedder, { flateStream: (cmap) => context.flateStream(inBlocks(cmap)), register: (object) => context.register(object) });
  return font;
}

/** What pdf-lib needs of its document to write a /ToUnicode. */
interface CmapContext { flateStream(text: string): unknown; register(object: unknown): unknown }

/** The rules for a /ToUnicode allow 100 entries in a block, but pdf-lib puts all of them into one, and some programs then ignore the rest. */
export const inBlocks = (cmap: string) => cmap.replace(/\d+ beginbfchar\n([^]*?)\nendbfchar/, (_, entries: string) => {
  const lines = entries.split('\n');
  const blocks: string[] = [];
  for (let i = 0; i < lines.length; i += 100) blocks.push(`${Math.min(100, lines.length - i)} beginbfchar\n${lines.slice(i, i + 100).join('\n')}\nendbfchar`);
  return blocks.join('\n');
});

/** Widths are the sum of each letter's width, because the PDF is drawn without kerning. */
export function measurer(fontOf: (key: FontKey) => PDFFont): Measure {
  const widths = new Map<string, number>();
  return (text, font, size) => {
    let sum = 0;
    for (const ch of text) {
      const key = `${font}${ch}`;
      let w = widths.get(key);
      if (w === undefined) widths.set(key, (w = fontOf(font).widthOfTextAtSize(ch, 1)));
      sum += w;
    }
    return sum * size;
  };
}
