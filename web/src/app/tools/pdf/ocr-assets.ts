/**
 * Where the OCR engine (tesseract.js) finds its files. Everything comes from our own origin:
 *  - the worker and the WebAssembly engine are copied from node_modules into /ocr/<version>/ by angular.json (lazy in the service worker);
 *  - the language data is NOT part of the build. deploy/fetch-ocr-data.sh puts it into /ocr-lang/<folder>/ on the host, and the engine
 *    downloads one language file only when that language is used, then keeps it in the browser.
 * OCR_LANG_FOLDER carries the first 7 characters of the pinned tessdata_fast commit, because the host caches the folder as immutable.
 */
export const OCR_VERSION = '7.0.0';
export const OCR_PATH = `/ocr/${OCR_VERSION}`;
export const OCR_LANG_FOLDER = 'tessdata-fast-8741641';
export const OCR_LANG_PATH = `/ocr-lang/${OCR_LANG_FOLDER}`;

export interface OcrLanguage {
  /** Tesseract language code; also the file name <code>.traineddata.gz. */
  code: string;
  /** English name (translated by the page). */
  name: string;
  /** Size of the download, in bytes (the gzipped file the script writes). */
  bytes: number;
}

export const OCR_LANGUAGES: readonly OcrLanguage[] = [
  { code: 'eng', name: 'English', bytes: 1976293 },
  { code: 'deu', name: 'German', bytes: 853415 },
  { code: 'fra', name: 'French', bytes: 608474 },
  { code: 'spa', name: 'Spanish', bytes: 1132419 },
  { code: 'ita', name: 'Italian', bytes: 1277924 },
  { code: 'por', name: 'Portuguese', bytes: 1004329 },
  { code: 'pol', name: 'Polish', bytes: 2040174 },
  { code: 'ukr', name: 'Ukrainian', bytes: 1622494 },
  { code: 'tur', name: 'Turkish', bytes: 2017169 },
];

export function ocrLanguage(code: string): OcrLanguage | undefined {
  return OCR_LANGUAGES.find((l) => l.code === code);
}

/** Address of one language file. Absolute on purpose: the app can be opened under a language prefix such as /pl/. */
export function ocrLangUrl(code: string, origin = ''): string {
  return `${origin}${OCR_LANG_PATH}/${code}.traineddata.gz`;
}
