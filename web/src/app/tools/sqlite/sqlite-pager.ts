export function pageCount(total: number, size: number): number {
  return Math.max(1, Math.ceil(total / size));
}

/** Keep a page number (0-based) inside 0..pageCount-1. */
export function clampPage(page: number, total: number, size: number): number {
  return Math.min(Math.max(0, Math.floor(page) || 0), pageCount(total, size) - 1);
}

export function offsetOf(page: number, size: number): number {
  return page * size;
}

/** 1-based first and last row number on a page; both 0 when there are no rows. */
export function rangeOf(page: number, total: number, size: number): { from: number; to: number } {
  if (total <= 0) return { from: 0, to: 0 };
  const from = page * size + 1;
  return { from, to: Math.min(total, from + size - 1) };
}
