import { ToolError } from '../tool-runner/tool-runner';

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

