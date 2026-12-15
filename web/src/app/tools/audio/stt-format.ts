/** Turns what the speech model returns into subtitle and text files. Pure functions, no browser APIs. */
export interface Segment { start: number; end: number; text: string }
/** One piece as the library returns it. The end of the last piece can be null. */
export interface RawChunk { timestamp: readonly [number | null, number | null]; text: string }

export const LINE_WIDTH = 42;
const MAX_CUE_CHARS = LINE_WIDTH * 2;
const MAX_CUE_SECONDS = 7;
const MIN_CUE_SECONDS = 1;
const MERGE_GAP_SECONDS = 0.5;
const PARAGRAPH_GAP_SECONDS = 2;

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

/**
 * Raw pieces to cues: text is tidied, empty pieces dropped, a missing end is filled from the next start (or the length of the
 * sound), times are kept in order, and `offset` (the start of the selected range in the file) is added.
 */
export function toSegments(chunks: readonly RawChunk[], offset = 0, soundSeconds?: number): Segment[] {
  const out: Segment[] = [];
  const kept = chunks.map((c) => ({ ...c, text: clean(c.text ?? '') })).filter((c) => c.text !== '');
  let prevEnd = 0;
  kept.forEach((c, i) => {
    const s0 = c.timestamp[0];
    const start = Math.max(Number.isFinite(s0) ? (s0 as number) : prevEnd, 0);
    const e0 = c.timestamp[1];
    const next = kept[i + 1]?.timestamp[0];
    let end = Number.isFinite(e0) ? (e0 as number) : Number.isFinite(next) ? (next as number) : (soundSeconds ?? start + 2);
    if (soundSeconds !== undefined) end = Math.min(end, Math.max(soundSeconds, start));
    if (end < start) end = start;
    prevEnd = end;
    out.push({ start: start + offset, end: end + offset, text: c.text });
  });
  return out;
}

/** Joins very short cues with a neighbour when they follow closely and the result still fits in two lines. */
export function mergeTiny(segments: readonly Segment[]): Segment[] {
  const out: Segment[] = [];
  for (const s of segments) {
    const prev = out.at(-1);
    if (prev && s.start - prev.end <= MERGE_GAP_SECONDS && (prev.end - prev.start < MIN_CUE_SECONDS || s.end - s.start < MIN_CUE_SECONDS) && prev.text.length + 1 + s.text.length <= MAX_CUE_CHARS && s.end - prev.start <= MAX_CUE_SECONDS) {
      out[out.length - 1] = { start: prev.start, end: Math.max(prev.end, s.end), text: `${prev.text} ${s.text}` };
    } else out.push({ ...s });
  }
  return out;
}

/** Breaks text into lines of at most `width` characters at spaces. A single longer word stays whole. */
export function wrapLines(text: string, width = LINE_WIDTH): string[] {
  const lines: string[] = [];
  let line = '';
  for (const w of clean(text).split(' ').filter(Boolean)) {
    if (line && line.length + 1 + w.length > width) { lines.push(line); line = w; }
    else line = line ? `${line} ${w}` : w;
  }
  if (line) lines.push(line);
  return lines;
}

/** Cues at most two lines and a few seconds long: longer ones are split at word boundaries, with time shared by length. */
export function splitLong(segments: readonly Segment[]): Segment[] {
  const out: Segment[] = [];
  for (const s of segments) {
    const words = s.text.split(' ');
    const parts: string[] = [];
    let cur = '';
    for (const w of words) {
      if (cur && wrapLines(`${cur} ${w}`).length > 2) { parts.push(cur); cur = w; }
      else cur = cur ? `${cur} ${w}` : w;
    }
    if (cur) parts.push(cur);
    const duration = s.end - s.start;
    // Also split cues that stay on screen for too long, if they have enough words to be split.
    while (parts.length < Math.ceil(duration / MAX_CUE_SECONDS) && parts.some((p) => p.includes(' '))) {
      const i = parts.reduce((best, p, k) => (p.length > parts[best].length ? k : best), 0);
      const w = parts[i].split(' ');
      const half = Math.ceil(w.length / 2);
      parts.splice(i, 1, w.slice(0, half).join(' '), w.slice(half).join(' '));
    }
    if (parts.length <= 1) { out.push({ ...s }); continue; }
    const total = parts.reduce((n, p) => n + p.length, 0);
    let t = s.start;
    parts.forEach((p, i) => {
      const end = i === parts.length - 1 ? s.end : t + (duration * p.length) / total;
      out.push({ start: t, end, text: p });
      t = end;
    });
  }
  return out;
}

/** The cues of a subtitle file. */
export const toCues = (segments: readonly Segment[]): Segment[] => splitLong(mergeTiny(segments));

/** HH:MM:SS<sep>mmm, rounded to the millisecond (so 59.9996 becomes 00:01:00,000 and never 00:00:59,1000). */
export function formatTimestamp(seconds: number, sep: ',' | '.'): string {
  const ms = Math.max(0, Math.round((Number.isFinite(seconds) ? seconds : 0) * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${p(h)}:${p(m)}:${p(s)}${sep}${p(ms % 1000, 3)}`;
}

/** Text inside a cue. "-->" would end the cue in a player, and "<" starts a tag, so they are written as entities. */
export const escapeCue = (text: string, html: boolean): string => {
  const t = html ? text.replace(/&/g, '&amp;') : text;
  return t.replace(/</g, '&lt;').replace(/>/g, '&gt;');
};

const cueBody = (s: Segment, html: boolean) => wrapLines(escapeCue(s.text, html)).join('\n');

export function toSrt(segments: readonly Segment[]): string {
  const cues = toCues(segments);
  return cues.map((s, i) => `${i + 1}\n${formatTimestamp(s.start, ',')} --> ${formatTimestamp(s.end, ',')}\n${cueBody(s, false)}\n`).join('\n');
}

export function toVtt(segments: readonly Segment[]): string {
  const cues = toCues(segments);
  return `WEBVTT\n\n${cues.map((s) => `${formatTimestamp(s.start, '.')} --> ${formatTimestamp(s.end, '.')}\n${cueBody(s, true)}\n`).join('\n')}`;
}

/** Plain text: pieces joined by spaces, with a blank line where the speaker paused for a while. */
export function toPlainText(segments: readonly Segment[]): string {
  let out = '';
  segments.forEach((s, i) => {
    if (i === 0) out = s.text;
    else out += (s.start - segments[i - 1].end > PARAGRAPH_GAP_SECONDS ? '\n\n' : ' ') + s.text;
  });
  return out;
}

/** A file name for the downloads, made from the audio file's own name on this device. */
export function transcriptName(inputName: string, ext: 'txt' | 'srt' | 'vtt'): string {
  const dot = inputName.lastIndexOf('.');
  const base = (dot > 0 ? inputName.slice(0, dot) : inputName).trim() || 'audio';
  return `${base}.${ext}`;
}
