import { baseName } from './photo';

/** Images larger than this are refused: reading them would take very long and may run the browser out of memory. */
export const MAX_OCR_BYTES = 25 * 1024 * 1024;

export type OcrImageProblem = 'unsupported' | 'too_big' | 'empty';

export const OCR_PROBLEM_TEXT: Readonly<Record<OcrImageProblem, string>> = {
  unsupported: 'Only PNG, JPEG and WebP images can be read.',
  too_big: 'This image is larger than {max}. Choose a smaller one.',
  empty: 'That file is empty.',
};

/** For a PNG, JPEG or WebP the browser cannot decode: every browser reads these, so the file is at fault. */
export const OCR_DAMAGED_TEXT = 'This image is damaged, or it is not really a PNG, JPEG or WebP image. Try another file.';

const EXT_TYPE: Readonly<Record<string, string>> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
const TYPES: ReadonlySet<string> = new Set(Object.values(EXT_TYPE));

/** The image type of a file, from its MIME type or else its extension; null when it is not PNG, JPEG or WebP. */
export function ocrImageType(file: { name: string; type: string }): string | null {
  const type = file.type.toLowerCase();
  if (TYPES.has(type)) return type;
  if (type !== '' && type !== 'application/octet-stream') return null;
  const ext = /\.([a-z0-9]+)$/i.exec(file.name)?.[1]?.toLowerCase() ?? '';
  return EXT_TYPE[ext] ?? null;
}

/** Null when the file can be read, otherwise what is wrong with it. */
export function checkOcrImage(file: { name: string; type: string; size: number }): OcrImageProblem | null {
  if (!ocrImageType(file)) return 'unsupported';
  if (file.size === 0) return 'empty';
  if (file.size > MAX_OCR_BYTES) return 'too_big';
  return null;
}

/** Name of the downloaded text file: the image name without its extension, plus `-text.txt`. */
export function ocrTextName(imageName: string): string {
  return `${baseName(imageName)}-text.txt`;
}

/** The recognised text without the engine's trailing blank lines; null when nothing was found. */
export function cleanOcrText(raw: string): string | null {
  const text = raw.replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
  return text === '' ? null : text;
}

const LANG_BY_UI: Readonly<Record<string, string>> = { pl: 'pol', uk: 'ukr', de: 'deu', es: 'spa', fr: 'fra', pt: 'por', it: 'ita', tr: 'tur' };

/** The OCR language that matches the interface language, or English. */
export function defaultOcrLanguage(ui: string): string {
  return LANG_BY_UI[ui] ?? 'eng';
}

/** Rows for a box that shows `text`: 4 to 20, with long lines counted as wrapped at about 80 characters. */
export function textRows(text: string): number {
  let rows = 0;
  for (const line of text.split('\n')) {
    rows += Math.max(1, Math.ceil(line.length / 80));
    if (rows >= 20) return 20;
  }
  return Math.max(4, rows);
}
