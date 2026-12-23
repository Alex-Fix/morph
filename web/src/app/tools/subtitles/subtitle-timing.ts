import { Cue, Notice, counted, stripTags } from './subtitle-types';

export type Stretch =
  | { kind: 'none' }
  | { kind: 'factor'; factor: number }
  | { kind: 'sync'; firstAt: number; lastAt: number };

export interface Adjust {
  /** Milliseconds added to every time (may be negative). */
  shiftMs: number;
  stretch: Stretch;
  stripTags: boolean;
  dropEmpty: boolean;
}

export const NO_ADJUST: Adjust = { shiftMs: 0, stretch: { kind: 'none' }, stripTags: false, dropEmpty: false };

export const MIN_FACTOR = 0.1;
export const MAX_FACTOR = 10;
/** Largest shift accepted (100 hours). */
export const MAX_SHIFT_MS = 360_000_000;

/** The factor that makes subtitles timed for a video at `fromFps` fit the same video at `toFps` (23.976 to 25 gives 0.95904). */
export function fpsFactor(fromFps: number, toFps: number): number | null {
  if (!(fromFps > 0) || !(toFps > 0) || !Number.isFinite(fromFps) || !Number.isFinite(toFps)) return null;
  return fromFps / toFps;
}

/**
 * Moves the first cue's start to `firstAt` and the last cue's start to `lastAt`, spreading everything between in proportion.
 * Returns null when that is impossible (fewer than two different start times, or a target order that is not increasing).
 */
export function syncFactor(cues: readonly Cue[], firstAt: number, lastAt: number): { factor: number; origin: number } | null {
  if (cues.length < 2) return null;
  const starts = cues.map((c) => c.start);
  const first = Math.min(...starts);
  const last = Math.max(...starts);
  if (!Number.isFinite(first) || !Number.isFinite(last) || last <= first || lastAt <= firstAt || ![firstAt, lastAt].every(Number.isFinite)) return null;
  const factor = (lastAt - firstAt) / (last - first);
  return Number.isFinite(factor) && factor > 0 ? { factor, origin: first } : null;
}

/** Applies stretch, then shift, then tag stripping and empty-cue removal. Never mutates the input. */
export function adjustCues(cues: readonly Cue[], a: Adjust): { cues: Cue[]; notices: Notice[] } {
  const notices: Notice[] = [];
  let map: (t: number) => number = (t) => t;
  if (a.stretch.kind === 'factor') {
    const f = a.stretch.factor;
    if (!(f >= MIN_FACTOR && f <= MAX_FACTOR)) notices.push({ text: 'The stretch factor must be between 0.1 and 10. It was not applied.' });
    else map = (t) => t * f;
  } else if (a.stretch.kind === 'sync') {
    const s = syncFactor(cues, a.stretch.firstAt, a.stretch.lastAt);
    if (!s) notices.push({ text: 'Two-point sync needs at least two subtitles and a later time for the last one. It was not applied.' });
    else { const at = a.stretch.firstAt; map = (t) => at + (t - s.origin) * s.factor; }
  }
  let shiftMs = a.shiftMs;
  if (!Number.isFinite(shiftMs) || Math.abs(shiftMs) > MAX_SHIFT_MS) {
    notices.push({ text: 'The shift is not a number. It was not applied.' });
    shiftMs = 0;
  }
  let clamped = 0;
  let removed = 0;
  let out: Cue[] = [];
  for (const c of cues) {
    const s = Math.round(map(c.start)) + shiftMs;
    const e = Math.round(map(c.end)) + shiftMs;
    const start = Math.max(0, s);
    const end = Math.max(start, e);
    if (!Number.isFinite(start) || !Number.isFinite(end)) { removed++; continue; }
    // Moved wholly before 0:00 (end clamped too): nothing of it is left to show.
    if ((s < 0 || e < 0) && end === 0) { removed++; continue; }
    if (s < 0 || e < 0) clamped++;
    out.push({ ...c, start, end });
  }
  if (clamped) notices.push(counted(clamped, '1 subtitle would start before 0:00 and was set to 0:00.', '{n} subtitles would start before 0:00 and were set to 0:00.'));
  if (removed) notices.push(counted(removed, '1 subtitle ended before 0:00 and was removed.', '{n} subtitles ended before 0:00 and were removed.'));
  if (a.stripTags) out = out.map((c) => ({ ...c, text: stripTags(c.text) }));
  if (a.dropEmpty) out = out.filter((c) => c.text.trim() !== '');
  return { cues: out, notices };
}

/** Notices about the cues themselves: empty text, overlaps. Overlap is judged in time order. */
export function checkCues(cues: readonly Cue[]): Notice[] {
  const notices: Notice[] = [];
  const empty = cues.filter((c) => c.text.trim() === '').length;
  if (empty) notices.push(counted(empty, '1 subtitle has no text.', '{n} subtitles have no text.'));
  const sorted = [...cues].sort((x, y) => x.start - y.start || x.end - y.end);
  let overlaps = 0;
  let reach = -1;
  for (const c of sorted) {
    if (c.start < reach) overlaps++;
    reach = Math.max(reach, c.end);
  }
  if (overlaps) notices.push(counted(overlaps, '1 subtitle overlaps the one before it.', '{n} subtitles overlap the one before them.'));
  return notices;
}
