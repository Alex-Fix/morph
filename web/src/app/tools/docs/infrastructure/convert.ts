import { ToolError } from '../../../core/tool-runner/tool-runner';

export const MAX_DOCX_BYTES = 25 * 1024 * 1024;
export const MAX_MARKDOWN = 1_000_000;

async function clean(html: string): Promise<string> {
  const { default: DOMPurify } = await import('dompurify');
  // Images are left out: they would be inlined as large data URLs.
  return DOMPurify.sanitize(html, { FORBID_TAGS: ['img', 'style'], FORBID_ATTR: ['style'], USE_PROFILES: { html: true } });
}

export async function markdownToHtml(text: string): Promise<string> {
  if (text.length > MAX_MARKDOWN) throw new ToolError(`That is too large for this page (limit ${MAX_MARKDOWN.toLocaleString('en')} characters).`, 'too_large');
  const { marked } = await import('marked');
  return clean(await marked.parse(text, { async: true, gfm: true }));
}

export interface DocxResult { html: string; text: string; warnings: number }

export async function docxToHtml(file: Blob): Promise<DocxResult> {
  if (file.size > MAX_DOCX_BYTES) throw new ToolError('This file is too large (limit 25 MB).', 'too_large');
  const mammoth = await import('mammoth');
  const arrayBuffer = await file.arrayBuffer();
  try {
    const [html, raw] = await Promise.all([mammoth.convertToHtml({ arrayBuffer }), mammoth.extractRawText({ arrayBuffer })]);
    return { html: await clean(html.value), text: raw.value.trim(), warnings: html.messages.length };
  } catch {
    throw new ToolError('This is not a readable .docx file. Older .doc files are not supported; save it as .docx first.', 'docx_invalid');
  }
}
