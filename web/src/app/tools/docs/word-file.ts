import { MAX_DOCX_BYTES, unreadableDocx } from './docx-file';

export const WORD_ACCEPT = '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export const isWordFile = (file: { name: string }) => /\.docx$/i.test(file.name);

/** What can be said without unpacking the file: the kind, the size and that it is a ZIP file, as every .docx is. An English text, or null. */
export async function wordFileProblem(file: File): Promise<string | null> {
  if (!isWordFile(file)) return 'Choose a .docx file. Older .doc files are not supported; save it as .docx first.';
  if (file.size === 0) return 'That file is empty.';
  if (file.size > MAX_DOCX_BYTES) return 'This file is too large (limit 25 MB).';
  try {
    const [p, k, three, four] = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    return p === 0x50 && k === 0x4b && three === 3 && four === 4 ? null : unreadableDocx().message;
  } catch {
    return 'This file could not be read.';
  }
}
