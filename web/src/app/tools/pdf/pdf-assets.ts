/**
 * The font files pdf.js needs for PDFs that do not embed the standard fonts (Helvetica, Times, Courier, Symbol...).
 * They are copied to a folder named after the pdfjs-dist version (see angular.json), served from our own origin and cached by the service worker when first used.
 */
export const PDFJS_VERSION = '6.5.438';
export const PDF_FONTS_PATH = `pdf-fonts/${PDFJS_VERSION}/`;

/** Absolute address of the font folder, as the pdf.js worker needs it (with the trailing slash). */
export function pdfFontsUrl(base: string = document.baseURI): string {
  return new URL(PDF_FONTS_PATH, base).href;
}
