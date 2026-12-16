import { ToolError } from '../../core/tool-runner/tool-runner';
import { clean, FORBIDDEN_TAGS, MAX_MARKDOWN, markdownToHtml } from '../../core/markdown/render';
import { mammothApi } from './mammoth-api';
import { declaredZipSize, inflatedZipWithin } from './zip-size';

export const MAX_DOCX_BYTES = 25 * 1024 * 1024;
export const MAX_DOCX_UNPACKED = 200 * 1024 * 1024;
export { clean, FORBIDDEN_TAGS, MAX_MARKDOWN, markdownToHtml };

export interface DocxResult { html: string; text: string; warnings: number }

export async function docxToHtml(file: Blob): Promise<DocxResult> {
  if (file.size > MAX_DOCX_BYTES) throw new ToolError('This file is too large (limit 25 MB).', 'too_large');
  const arrayBuffer = await file.arrayBuffer();
  const unpacked = declaredZipSize(arrayBuffer);
  if (unpacked === null) throw new ToolError('This is not a readable .docx file. Older .doc files are not supported; save it as .docx first.', 'docx_invalid');
  if (unpacked > MAX_DOCX_UNPACKED) throw new ToolError('This document is too large once unpacked (limit 200 MB).', 'too_large');
  // The header can lie about sizes, so also count what the entries really inflate to.
  const real = await inflatedZipWithin(arrayBuffer, MAX_DOCX_UNPACKED);
  if (real === null) throw new ToolError('This is not a readable .docx file. Older .doc files are not supported; save it as .docx first.', 'docx_invalid');
  if (!real) throw new ToolError('This document is too large once unpacked (limit 200 MB).', 'too_large');
  const mammoth = mammothApi(await import('mammoth'));
  let html: { value: string; messages: unknown[] };
  let raw: { value: string };
  try {
    // Images are skipped up front, so they are never turned into large data URLs.
    const skipImages = mammoth.images.imgElement(() => Promise.resolve({ src: '' }));
    html = await mammoth.convertToHtml({ arrayBuffer }, { convertImage: skipImages });
    raw = await mammoth.extractRawText({ arrayBuffer });
  } catch {
    throw new ToolError('This is not a readable .docx file. Older .doc files are not supported; save it as .docx first.', 'docx_invalid');
  }
  return { html: await clean(html.value), text: raw.value.trim(), warnings: html.messages.length };
}
