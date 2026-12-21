/** Pure helpers for the subtitles page (no Angular, no DOM), kept apart so they can be tested. */
import { Notice, SubFormat, SubtitleDoc } from './subtitle-types';

/** Longest number text read from a field. */
export const MAX_NUMBER_CHARS = 12;
/** Largest magnitude accepted for a typed number (a shift of this many seconds is far beyond any film). */
export const MAX_NUMBER = 10_000_000;

/**
 * A typed decimal ("1.5", "-2,5", ".5") to a number, or null when it is empty, too long, not a plain number,
 * not finite or too large. Linear time: the text is checked character by character, not with a backtracking pattern.
 */
export function parseNumber(raw: string): number | null {
  const t = raw.trim().replace(',', '.');
  if (t === '' || t.length > MAX_NUMBER_CHARS) return null;
  let digits = 0;
  let dots = 0;
  for (let i = 0; i < t.length; i++) {
    const ch = t.charCodeAt(i);
    if (ch >= 48 && ch <= 57) digits++;
    else if (ch === 46) dots++;
    else if (!(i === 0 && (ch === 43 || ch === 45))) return null;
  }
  if (digits === 0 || dots > 1) return null;
  const n = Number(t);
  return Number.isFinite(n) && Math.abs(n) <= MAX_NUMBER ? n : null;
}

const STATS_EXT = new Set(['srt', 'vtt', 'ass', 'ssa', 'txt']);

/** The input extension reported in stats: the file's own extension only when it is a known subtitle one, else the detected format. */
export function statsInputExt(fileName: string | null, detected: SubFormat): string {
  const ext = fileName ? /\.([A-Za-z0-9]{1,10})$/.exec(fileName)?.[1].toLowerCase() : undefined;
  return ext && STATS_EXT.has(ext) ? ext : detected;
}

/**
 * Stats: one record per distinct action (copy or download) and output for the loaded file. Returns true the first
 * time `key` is seen and remembers it, so pressing Copy twice does not count twice.
 */
export function firstTime(seen: Set<string>, key: string): boolean {
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
}

export const LOSS_NOTICE: Notice = { text: 'Some formatting (speaker tags, positions, styles) is not kept.' };

/** The notice for writing a format back to itself when the file has features the writer does not keep. */
export function lossNotice(doc: SubtitleDoc | null, out: SubFormat): Notice[] {
  return doc && doc.lossy && doc.format === out ? [LOSS_NOTICE] : [];
}

/** Leaving the drop area only counts when the pointer did not just move into a child of it. */
export function leftArea(area: { contains(n: unknown): boolean }, related: unknown): boolean {
  return !(related && area.contains(related));
}

export const editAreaId = (id: number) => `sub-edit-${id}`;
export const editButtonId = (id: number) => `sub-edit-btn-${id}`;
