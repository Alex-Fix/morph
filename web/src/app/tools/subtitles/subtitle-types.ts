/** Shared types and time helpers for the subtitle tool. Pure code: no Angular, no DOM. */
export type SubFormat = 'srt' | 'vtt' | 'ass';
export const FORMATS: readonly SubFormat[] = ['srt', 'vtt', 'ass'];

/** One subtitle. Times are whole milliseconds. `text` uses plain lines (\n) and only <i>, <b>, <u>, <s> style tags (other tags from SRT/VTT are kept as written). */
export interface Cue { id: number; start: number; end: number; text: string }

/** A message for the person: an English text (also the translation key) with optional {placeholders}. */
export interface Notice { text: string; params?: Readonly<Record<string, number | string>> }

/** A notice about `n` things; one thing has its own text, since "1 subtitles" is wrong in most languages. */
export const counted = (n: number, one: string, many: string): Notice => (n === 1 ? { text: one } : { text: many, params: { n } });

/** `lossy`: the file has formatting (VTT settings/STYLE/REGION/unsupported tags, ASS styles/positioning) that writing the same format again does not keep. */
export interface SubtitleDoc { format: SubFormat; cues: Cue[]; notices: Notice[]; lossy?: boolean }

/** The one style the ASS writer emits. A file whose styles differ from this loses them when written as ASS again. */
export const ASS_DEFAULT_STYLE = 'Style: Default,Arial,64,&H00FFFFFF,&H000000FF,&H00000000,&H64000000,0,0,0,0,100,100,0,0,1,2,1,2,60,60,50,1';

/** Largest input accepted (characters or bytes). */
export const MAX_INPUT = 5 * 1024 * 1024;
/** Most cues read from one file. */
export const MAX_CUES = 50_000;
/** Longest line that can be a timing line. Longer lines are text. */
export const MAX_TIMING_LINE = 300;

/** A failure that is safe to show: the message is a plain English text. */
export class SubtitleError extends Error {
  constructor(message: string) { super(message); this.name = 'SubtitleError'; }
}

/**
 * Reads `MM:SS.mmm`, `HH:MM:SS,mmm` or `H:MM:SS.cc`. The fraction may have 1 to 3 digits and counts as a decimal
 * (".5" is 500 ms, ".05" is 50 ms). Returns null for anything else.
 */
export function parseTimestamp(raw: string): number | null {
  if (raw.length === 0 || raw.length > 16) return null;
  const parts = raw.split(':');
  if (parts.length < 2 || parts.length > 3) return null;
  const last = parts[parts.length - 1];
  const sep = Math.max(last.lastIndexOf('.'), last.lastIndexOf(','));
  const secText = sep < 0 ? last : last.slice(0, sep);
  const fracText = sep < 0 ? '' : last.slice(sep + 1);
  const nums = [...parts.slice(0, -1), secText];
  if (!nums.every((p) => /^\d{1,3}$/.test(p)) || !/^\d{0,3}$/.test(fracText)) return null;
  if (sep >= 0 && fracText === '') return null;
  const [h, m, s] = parts.length === 3 ? nums.map(Number) : [0, ...nums.map(Number)];
  if (m > 59 || s > 59) return null;
  const ms = fracText === '' ? 0 : Number(fracText.padEnd(3, '0'));
  return ((h * 60 + m) * 60 + s) * 1000 + ms;
}

/** A clock text or plain seconds ("1:02:03.5", "62,5") to milliseconds, or null. Used for the sync fields. */
export function parseClock(raw: string): number | null {
  const t = raw.trim();
  if (t.includes(':')) return parseTimestamp(t);
  if (!/^\d{1,7}(?:[.,]\d{1,3})?$/.test(t)) return null;
  return Math.round(Number(t.replace(',', '.')) * 1000);
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** `HH:MM:SS,mmm` (SRT) or `HH:MM:SS.mmm` (VTT). */
export function formatClock(ms: number, sep: ',' | '.'): string {
  const t = Math.max(0, Math.round(ms));
  const h = Math.floor(t / 3_600_000);
  return `${pad(h)}:${pad(Math.floor(t / 60_000) % 60)}:${pad(Math.floor(t / 1000) % 60)}${sep}${pad(t % 1000, 3)}`;
}

/** `H:MM:SS.cc` (ASS keeps centiseconds). */
export function formatAssClock(ms: number): string {
  const cs = Math.max(0, Math.round(ms / 10));
  return `${Math.floor(cs / 360_000)}:${pad(Math.floor(cs / 6000) % 60)}:${pad(Math.floor(cs / 100) % 60)}.${pad(cs % 100)}`;
}

export function formatFor(format: SubFormat, ms: number): string {
  return format === 'srt' ? formatClock(ms, ',') : format === 'vtt' ? formatClock(ms, '.') : formatAssClock(ms);
}

/** Removes every tag: HTML-like ones (<i>, <font color="red">, <c.loud>, <v Bob>, <00:01.000>) and {\...} override blocks. */
export function stripTags(text: string): string {
  return text.replace(/<\/?[A-Za-z][^<>\n]{0,200}>|<\d{1,2}:\d{2}[:.\d]{0,12}>|\{\\[^{}\n]{0,400}\}/g, '');
}
