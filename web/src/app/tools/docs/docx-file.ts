import { ToolError } from '../../core/tool-runner/tool-runner';
import { declaredZipSize, inflatedZipWithin, onlyChecked } from './zip-size';

export const MAX_DOCX_BYTES = 25 * 1024 * 1024;
export const MAX_DOCX_UNPACKED = 200 * 1024 * 1024;

export const unreadableDocx = () => new ToolError('This is not a readable .docx file. Older .doc files are not supported; save it as .docx first.', 'docx_invalid');
export const unpackedTooLarge = () => new ToolError('This document is too large once unpacked (limit 200 MB).', 'too_large');

/** The bytes of a .docx, after checks on its size, its unpacked size and that it is a ZIP file at all. */
export async function readDocx(file: Blob): Promise<ArrayBuffer> {
  if (file.size > MAX_DOCX_BYTES) throw new ToolError('This file is too large (limit 25 MB).', 'too_large');
  const arrayBuffer = await file.arrayBuffer();
  const unpacked = declaredZipSize(arrayBuffer);
  if (unpacked === null) throw unreadableDocx();
  if (unpacked > MAX_DOCX_UNPACKED) throw unpackedTooLarge();
  // The header can lie about sizes, so also count what the entries really inflate to.
  const real = await inflatedZipWithin(arrayBuffer, MAX_DOCX_UNPACKED);
  if (real === null) throw unreadableDocx();
  if (!real) throw unpackedTooLarge();
  // `mammoth` and the PDF conversion open the file with this library, so it has to see the same entries.
  const { default: JSZip } = await import('jszip');
  let same: boolean;
  try { same = onlyChecked(arrayBuffer, (await JSZip.loadAsync(arrayBuffer)).files); } catch { same = false; }
  if (!same) throw unreadableDocx();
  return arrayBuffer;
}
