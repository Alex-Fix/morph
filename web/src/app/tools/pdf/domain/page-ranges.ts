/** Inclusive, 1-based page range. */
export interface PageRange {
  from: number;
  to: number;
}

export type ParseResult = { ok: true; ranges: PageRange[] } | { ok: false; error: string };

/**
 * Parses "1-3, 5, 8-" against a document of `pageCount` pages.
 * "8-" means page 8 to the last page; "-3" means page 1 to 3.
 */
export function parseRanges(text: string, pageCount: number): ParseResult {
  const parts = text.split(/[,;]/).map((p) => p.trim());
  if (parts.every((p) => p === '')) return { ok: false, error: 'Enter at least one page or range, for example 1-3, 5, 8-.' };
  const ranges: PageRange[] = [];
  for (const part of parts) {
    if (part === '') return { ok: false, error: 'Remove the empty entry between commas.' };
    const m = /^(\d*)\s*(-)?\s*(\d*)$/.exec(part);
    if (!m || (m[1] === '' && m[3] === '') ) return { ok: false, error: `"${part}" is not a page or range.` };
    let from: number;
    let to: number;
    if (!m[2]) {
      if (m[3] !== '' && m[1] !== '') return { ok: false, error: `"${part}" is not a page or range.` };
      from = to = Number(m[1] || m[3]);
    } else {
      from = m[1] === '' ? 1 : Number(m[1]);
      to = m[3] === '' ? pageCount : Number(m[3]);
    }
    if (from < 1 || to < 1) return { ok: false, error: 'Pages start at 1.' };
    if (from > pageCount || to > pageCount) return { ok: false, error: `"${part}" is outside the document (${pageCount} ${pageCount === 1 ? 'page' : 'pages'}).` };
    if (from > to) return { ok: false, error: `"${part}" goes backwards. Write it as ${to}-${from}.` };
    ranges.push({ from, to });
  }
  return { ok: true, ranges };
}

/** Zero-based page indices for a range. */
export function indicesOf(r: PageRange): number[] {
  return Array.from({ length: r.to - r.from + 1 }, (_, i) => r.from - 1 + i);
}
