import { I18n } from '../i18n/i18n.service';

export type ImageProblem = 'type' | 'empty' | 'too-big' | 'damaged' | 'unreadable';

interface FileInfo { name: string; type: string; size: number }

/** What a tool takes. The type sentence is an English text that every language has (`tools/common.ts`). */
export interface ImageRule {
  accepts(file: FileInfo): boolean;
  typeText: string;
  maxBytes?: number;
}

export const ONLY_WEB_IMAGES = 'Only PNG, JPEG and WebP images are supported.';

/** Any picture the browser may be able to open; whether it can shows when it is decoded. */
export const ANY_IMAGE: ImageRule = {
  accepts: (f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i.test(f.name),
  typeText: 'Choose an image file.',
};

/** What can be said without opening the file. Null when nothing is wrong so far. */
export function checkImageFile(file: FileInfo, rule: ImageRule): Exclude<ImageProblem, 'damaged' | 'unreadable'> | null {
  if (!rule.accepts(file)) return 'type';
  if (file.size === 0) return 'empty';
  if (rule.maxBytes !== undefined && file.size > rule.maxBytes) return 'too-big';
  return null;
}

/**
 * Why a picture could not be decoded. Every browser opens PNG, JPEG and WebP, so there the file is at fault; for the rest
 * (HEIC, TIFF) the browser may be. An iPhone photo named .jpg can still be HEIC, so the first bytes count too.
 */
export async function decodeProblem(file: File): Promise<'damaged' | 'unreadable'> {
  const claimsCommon = /^image\/(png|jpeg|webp)$/.test(file.type) || /\.(png|jpe?g|webp)$/i.test(file.name);
  if (!claimsCommon) return 'unreadable';
  const head = await file.slice(4, 8).text().catch(() => '');
  return head === 'ftyp' ? 'unreadable' : 'damaged';
}

/** The whole check: type, size, and opening the picture once. Null when the tool can use it. */
export async function checkImage(file: File, rule: ImageRule): Promise<ImageProblem | null> {
  const problem = checkImageFile(file, rule);
  if (problem) return problem;
  try {
    (await createImageBitmap(file)).close();
    return null;
  } catch {
    return decodeProblem(file);
  }
}

/** The file to open where only one fits: the first one the tool takes, else the first, whose message then says what is wrong. */
export function firstImage(files: readonly File[], rule: ImageRule): File | undefined {
  return files.find((f) => rule.accepts(f)) ?? files[0];
}

export function imageProblemText(i18n: I18n, problem: ImageProblem, rule: ImageRule): string {
  switch (problem) {
    case 'type': return i18n.t(rule.typeText);
    case 'empty': return i18n.t('That file is empty.');
    case 'too-big': return i18n.t('This image is larger than {max}. Choose a smaller one.', { max: `${Math.round((rule.maxBytes ?? 0) / 1048576)} MB` });
    case 'damaged': return i18n.t('This image is damaged, or it is not really a PNG, JPEG or WebP image. Try another file.');
    case 'unreadable': return i18n.t('This browser cannot read that image. Try a PNG, JPEG or WebP file.');
  }
}
