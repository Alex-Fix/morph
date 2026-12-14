import { ToolError } from '../../../core/tool-runner/tool-runner';
import { declaredZipSize } from './zip-size';

export const MAX_DOCX_BYTES = 25 * 1024 * 1024;
export const MAX_DOCX_UNPACKED = 200 * 1024 * 1024;
export const MAX_MARKDOWN = 1_000_000;

/** Tags that could load remote content or show form controls in an exported file. */
export const FORBIDDEN_TAGS = ['img', 'style', 'form', 'input', 'button', 'textarea', 'select', 'option', 'audio', 'video', 'source', 'track', 'picture', 'iframe', 'object', 'embed', 'link', 'meta'];

export async function clean(html: string): Promise<string> {
  const { default: DOMPurify } = await import('dompurify');
  // Links open in a new tab so the page and its input stay put; in-page "#" links are dropped.
  const hook = (node: Element) => {
    if (node.tagName !== 'A') return;
    const href = node.getAttribute('href') ?? '';
    if (href.startsWith('#')) node.removeAttribute('href');
    else {
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer');
    }
  };
  DOMPurify.addHook('afterSanitizeAttributes', hook);
  try {
    return DOMPurify.sanitize(html, { FORBID_TAGS: FORBIDDEN_TAGS, FORBID_ATTR: ['style'], ADD_ATTR: ['target'], USE_PROFILES: { html: true } });
  } finally {
    DOMPurify.removeHook('afterSanitizeAttributes', hook);
  }
}

export async function markdownToHtml(text: string): Promise<string> {
  if (text.length > MAX_MARKDOWN) throw new ToolError(`That is too large for this page (limit ${MAX_MARKDOWN.toLocaleString('en')} characters).`, 'too_large');
  const { Marked } = await import('marked');
  // Task list boxes become symbols: form controls are not allowed in the output.
  const md = new Marked({ gfm: true, renderer: { checkbox: ({ checked }: { checked: boolean }) => (checked ? '☑ ' : '☐ ') } });
  return clean(await md.parse(text, { async: true }));
}

export interface DocxResult { html: string; text: string; warnings: number }

export async function docxToHtml(file: Blob): Promise<DocxResult> {
  if (file.size > MAX_DOCX_BYTES) throw new ToolError('This file is too large (limit 25 MB).', 'too_large');
  const arrayBuffer = await file.arrayBuffer();
  const unpacked = declaredZipSize(arrayBuffer);
  if (unpacked === null) throw new ToolError('This is not a readable .docx file. Older .doc files are not supported; save it as .docx first.', 'docx_invalid');
  if (unpacked > MAX_DOCX_UNPACKED) throw new ToolError('This document is too large once unpacked (limit 200 MB).', 'too_large');
  // mammoth is CommonJS: the browser bundle exposes its API on `default`, Node (tests) on the namespace itself.
  const ns = await import('mammoth');
  const mammoth = ('default' in ns && ns.default ? ns.default : ns) as typeof ns;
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
