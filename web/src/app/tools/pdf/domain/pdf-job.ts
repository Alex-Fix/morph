import { PageRange } from './page-ranges';

export type PdfJob =
  | { op: 'inspect'; file: Blob }
  | { op: 'merge'; files: Blob[] }
  | { op: 'split'; file: Blob; ranges: PageRange[]; mode: 'separate' | 'single' };

export interface PdfOutput {
  /** Page count of each output file (inspect: of the input). */
  files: { bytes: Uint8Array<ArrayBuffer>; pages: number }[];
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** Download name for an output. Never derived from user file names in stats. */
export function outputName(op: 'merge' | 'split', index: number, total: number): string {
  if (op === 'merge') return 'merged.pdf';
  return total === 1 ? 'extract.pdf' : `part-${index + 1}.pdf`;
}
