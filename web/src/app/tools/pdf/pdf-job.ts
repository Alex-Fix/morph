import { PageRange } from './page-ranges';
import { Placement } from './sign-geometry';
import { CompressLevel } from './pdf-compress';
import { FormInfo, FormValue } from './pdf-form-model';

export type Rotation = 0 | 90 | 180 | 270;

export type PdfJob =
  | { op: 'inspect'; file: Blob }
  | { op: 'merge'; files: Blob[] }
  | { op: 'organize'; file: Blob; ranges: PageRange[] | null; rotate: Rotation; reverse: boolean }
  | { op: 'arrange'; file: Blob; pages: { index: number; rotate: Rotation }[] }
  | { op: 'compress'; file: Blob; level: CompressLevel }
  | { op: 'redact'; file: Blob; pages: { index: number; jpeg: Uint8Array<ArrayBuffer>; widthPt: number; heightPt: number }[] }
  | { op: 'sign'; file: Blob; png: Uint8Array<ArrayBuffer>; placements: Placement[] }
  | { op: 'form-read'; file: Blob }
  | { op: 'form-fill'; file: Blob; values: [number, FormValue][]; flatten: boolean; /** Folder of the font files, with a slash at the end. */ fontsUrl: string }
  | { op: 'split'; file: Blob; ranges: PageRange[]; mode: 'separate' | 'single' };

export interface PdfOutput {
  /** Page count of each output file (inspect: of the input). */
  files: { bytes: Uint8Array<ArrayBuffer>; pages: number }[];
  /** Compress only: how many pictures there were, how many were made smaller, and the size of the input. */
  /** form-read: the fields of the form. */
  form?: FormInfo;
  compress?: { images: number; recoded: number; inputBytes: number };
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** Download name for an output. Never derived from user file names in stats. */
export function outputName(op: 'merge' | 'split' | 'organize' | 'arrange' | 'compress' | 'sign' | 'redact' | 'fill', index: number, total: number): string {
  if (op === 'merge') return 'merged.pdf';
  if (op === 'organize') return 'organized.pdf';
  if (op === 'arrange') return 'arranged.pdf';
  if (op === 'compress') return 'compressed.pdf';
  if (op === 'sign') return 'signed.pdf';
  if (op === 'redact') return 'redacted.pdf';
  if (op === 'fill') return 'filled.pdf';
  return total === 1 ? 'extract.pdf' : `part-${index + 1}.pdf`;
}
