/** Start and end times typed by a person, shared by the tools that cut sound and video. No DOM, no Angular. */

export class TimeError extends Error {
  /** `format`: the text is not a time, so the page can say what to type in the language shown. */
  constructor(message: string, readonly reason: 'format' | 'range' = 'range') {
    super(message);
  }
}

/** Seconds; null means the start or the end of the file. */
export interface Trim { start: number | null; end: number | null }

/** "90", "1:30", "01:02:03.5" to seconds. Empty means not set. */
export function parseTime(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (t === '') return null;
  const parts = t.split(':');
  if (parts.length > 3 || parts.some((p) => !/^\d+(\.\d+)?$/.test(p))) throw new TimeError(`"${t}" is not a time. Use seconds (90) or minutes:seconds (1:30).`, 'format');
  const n = parts.map(Number).reduce((acc, p) => acc * 60 + p, 0);
  if (!Number.isFinite(n) || n > 24 * 3600) throw new TimeError('That time is too large.');
  return n;
}

export function checkTrim(start: number | null, end: number | null): Trim {
  if (start !== null && end !== null && end <= start) throw new TimeError('The end must be later than the start.');
  return { start, end };
}
