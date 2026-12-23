import { clean, FORBIDDEN_TAGS, MAX_MARKDOWN, markdownToHtml } from '../../core/markdown/render';
import { MAX_DOCX_BYTES, MAX_DOCX_UNPACKED, readDocx, unreadableDocx } from './docx-file';
import { mammothApi } from './mammoth-api';

export { MAX_DOCX_BYTES, MAX_DOCX_UNPACKED };
export { clean, FORBIDDEN_TAGS, MAX_MARKDOWN, markdownToHtml };

export interface DocxResult { html: string; text: string; warnings: number }

export async function docxToHtml(file: Blob): Promise<DocxResult> {
  const arrayBuffer = await readDocx(file);
  const mammoth = mammothApi(await import('mammoth'));
  let html: { value: string; messages: unknown[] };
  let raw: { value: string };
  try {
    // Images are skipped up front, so they are never turned into large data URLs.
    const skipImages = mammoth.images.imgElement(() => Promise.resolve({ src: '' }));
    html = await mammoth.convertToHtml({ arrayBuffer }, { convertImage: skipImages });
    raw = await mammoth.extractRawText({ arrayBuffer });
  } catch {
    throw unreadableDocx();
  }
  return { html: await clean(html.value), text: raw.value.trim(), warnings: html.messages.length };
}
