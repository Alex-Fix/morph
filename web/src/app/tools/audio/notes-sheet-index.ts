import { Placed } from './notes-bars';
import { DetectedNote } from './notes-segment';
import { PianoScore } from './piano-score';

/** Parts of a whole note that places on the sheet are counted in: the ones of `piano-score.ts`. A sixteenth of a melody is six of them. */
export const WHOLE = 96;
const SIXTEENTH = WHOLE / 16;

/** Where a note stands on the sheet, and when it sounds in the recording. */
export interface WrittenNote { voice: number; at: number; to: number; midi: number; start: number; end: number }
/** One drawn note. A long note that was cut into tied parts has several. */
export interface DrawnNote { voice: number; at: number; midi: number; head: () => Element | undefined }
/** A bar on the drawing, over all its staves, in pixels. `line` counts the lines of music. */
export interface BarBox { x: number; y: number; width: number; height: number; line: number }
/** What the drawing looks like. `bars` has a hole where a bar was not drawn. */
export interface Drawn { bars: readonly (BarBox | undefined)[]; notes: readonly DrawnNote[] }
/** A note of the recording with its parts on the sheet. */
export interface SheetNote { start: number; end: number; parts: readonly DrawnNote[] }

/** The shortest time that a note is marked. */
const MIN_SHOWN = 0.15;

/** The voices are numbered like in the MusicXML: 1 and 2 in the upper staff, 5 and 6 in the lower one. */
export function writtenPiano(score: Pick<PianoScore, 'staves'>, notes: readonly DetectedNote[]): WrittenNote[] {
  const ends = new Map(notes.map((n) => [`${n.midi}:${n.start}`, n.end]));
  return score.staves.flatMap((staff, s) => staff.flatMap((chords, v) => chords.flatMap((c) => c.midis.map((midi, i) => {
    const start = c.times[i];
    return { voice: s * 4 + v + 1, at: c.at, to: c.to, midi, start, end: ends.get(`${midi}:${start}`) ?? start };
  }))));
}

/** `placed` has the notes in the same order. */
export const writtenMelody = (placed: readonly Placed[], notes: readonly DetectedNote[]): WrittenNote[] =>
  placed.map((p, i) => ({ voice: 1, at: p.at * SIXTEENTH, to: p.to * SIXTEENTH, midi: p.midi, start: notes[i].start, end: notes[i].end }));

/** The notes that are on the drawing, in the order they start. */
export function indexSheet(written: readonly WrittenNote[], drawn: readonly DrawnNote[]): SheetNote[] {
  const own = new Map<string, DrawnNote[]>();
  for (const d of drawn) { const key = `${d.voice}:${d.midi}`; const list = own.get(key); if (list) list.push(d); else own.set(key, [d]); }
  return written
    .map((w) => ({ start: w.start, end: Math.max(w.end, w.start + MIN_SHOWN), parts: (own.get(`${w.voice}:${w.midi}`) ?? []).filter((d) => d.at >= w.at && d.at < w.to) }))
    .filter((n) => n.parts.length)
    .sort((a, b) => a.start - b.start);
}

/** The notes whose keys are down at a time. Those that start from `until` on are not played: they come after the repeated bars. */
export function soundingAt(notes: readonly SheetNote[], seconds: number, until = Infinity): SheetNote[] {
  const out: SheetNote[] = [];
  for (const n of notes) { if (n.start > seconds || n.start >= until) break; if (seconds < n.end) out.push(n); }
  return out;
}

/** The bar at a point of the drawing: the line at that height (or the nearest one), and the bar at that place in it. */
export function barAtPoint(bars: readonly (BarBox | undefined)[], x: number, y: number): number | null {
  let best: { i: number; far: number } | null = null;
  bars.forEach((b, i) => {
    if (!b) return;
    const up = Math.max(b.y - y, y - b.y - b.height, 0);
    const side = Math.max(b.x - x, x - b.x - b.width, 0);
    // The line decides first.
    const far = up * 1e4 + side;
    if (!best || far < best.far) best = { i, far };
  });
  return (best as { i: number } | null)?.i ?? null;
}
