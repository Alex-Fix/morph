import { dataFileName } from './sandbox-files';
import { OutFile, SANDBOX_LIMITS as LIMITS } from './sandbox-model';

/** Checks for what a sandbox worker answers. The code in the sandbox may have changed anything in its worker, so the page trusts none of it. */

const abByteLength = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')!.get!;

/** A real ArrayBuffer (from any realm), checked by its internal slot rather than by its prototype or tag, which can be faked. */
export function isArrayBuffer(v: unknown): v is ArrayBuffer {
  try {
    abByteLength.call(v);
    return true;
  } catch {
    return false;
  }
}

/** A string cut to `max`, or undefined for anything else. */
export const capped = (v: unknown, max: number): string | undefined => (typeof v === 'string' ? (v.length > max ? v.slice(0, max) : v) : undefined);
/** A whole number from 0 to `max`; 0 for anything that is not one. */
export const count = (v: unknown, max: number): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(Math.floor(v), max) : 0);

/** The files the code left: names cleaned again, limits checked again, the bytes wrapped as a download that no browser renders. `refused` is the worker's own count. */
export function parseOutFiles(list: unknown, refused: unknown): { files: OutFile[]; skippedFiles: number } {
  const files: OutFile[] = [];
  let skippedFiles = count(refused, 1_000_000);
  const taken = new Set<string>();
  let total = 0;
  for (const f of Array.isArray(list) ? (list as unknown[]) : []) {
    const name = f && typeof f === 'object' ? (f as Record<string, unknown>)['name'] : undefined;
    const bytes = f && typeof f === 'object' ? (f as Record<string, unknown>)['data'] : undefined;
    if (typeof name !== 'string' || !isArrayBuffer(bytes) || files.length >= LIMITS.maxOutputFiles || bytes.byteLength > LIMITS.maxOutputFileBytes || total + bytes.byteLength > LIMITS.maxOutputTotalBytes) {
      skippedFiles++;
      continue;
    }
    const clean = dataFileName(name, taken);
    taken.add(clean);
    total += bytes.byteLength;
    files.push({ name: clean, blob: new Blob([bytes], { type: 'application/octet-stream' }) });
  }
  return { files, skippedFiles };
}
