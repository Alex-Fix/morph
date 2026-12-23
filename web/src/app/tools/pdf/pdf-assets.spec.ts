import { describe, expect, it } from 'vitest';
import { PDFJS_VERSION, PDF_FONTS_LIBERATION, pdfFontsUrl } from './pdf-assets';

describe('pdf fonts address', () => {
  it('is an absolute address under the app origin with a trailing slash', () => {
    expect(pdfFontsUrl('https://morph.example/pdf')).toBe(`https://morph.example/pdf-fonts/${PDFJS_VERSION}-${PDF_FONTS_LIBERATION}/`);
    expect(pdfFontsUrl('https://morph.example/de/pdf')).toBe(`https://morph.example/de/pdf-fonts/${PDFJS_VERSION}-${PDF_FONTS_LIBERATION}/`);
  });
});
