import { FontKey } from '../../shared/pdf/layout';

/**
 * The fonts that go into the PDF: Liberation 2.1.5 (SIL Open Font License), served from our own origin in
 * `public/fonts/liberation-2.1.5/` with the licence. `npm run check:assets` compares the files with their checksums.
 */
export const FONTS_VERSION = 'liberation-2.1.5';
export type WordFamily = 'sans' | 'serif';

const STYLE: Readonly<Partial<Record<FontKey, string>>> = { bold: 'Bold', italic: 'Italic', boldItalic: 'BoldItalic' };

export const fontFile = (family: WordFamily, key: FontKey) => `Liberation${family === 'sans' ? 'Sans' : 'Serif'}-${STYLE[key] ?? 'Regular'}.ttf`;
