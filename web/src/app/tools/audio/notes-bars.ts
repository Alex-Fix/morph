import { Loop } from './notes-player';
import { DetectedNote } from './notes-segment';
import { Key } from './piano-key';

export const TIME_SIGNATURES = ['2/4', '3/4', '4/4', '6/8', '12/8'] as const;
export type TimeSignature = (typeof TIME_SIGNATURES)[number];

export interface Metre {
  /** What stands above and below in the time signature. */
  top: number;
  bottom: number;
  /** The length of a bar in sixteenths. */
  sixteenths: number;
  /** Beats that a person counts: in 6/8 there are two, of three eighths each. */
  beats: number;
  compound: boolean;
}
export function metreOf(time: TimeSignature): Metre {
  const [top, bottom] = time.split('/').map(Number);
  const compound = bottom === 8;
  return { top, bottom, sixteenths: (top * 16) / bottom, beats: compound ? top / 3 : top, compound };
}

/** How the notes of a melody are written down. */
export interface Notation {
  time: TimeSignature;
  /** Quarter notes from the first note to the first whole bar: an upbeat. 0 when the first note starts a bar. */
  upbeat: number;
  /** Sharps (above 0) or flats (below 0). */
  fifths: number;
}
export const PLAIN_NOTATION: Notation = { time: '4/4', upbeat: 0, fifths: 0 };

/** Sixteenths of rest before the first note. An upbeat gets a bar of its own that starts with rests, so that all bars are whole. */
export function leadIn({ time, upbeat }: Pick<Notation, 'time' | 'upbeat'>): number {
  const bar = metreOf(time).sixteenths;
  const up = Math.round(upbeat * 4) % bar;
  return up ? bar - up : 0;
}

/** Seconds from the start of the analysed part. The first bar can start before it. */
export interface TimeBar { start: number; end: number }

/** A note of a melody on a grid of sixteenths, where the first bar starts at 0. `late` is how far it was moved: it could not start before the one before it ended. */
export interface Placed { midi: number; at: number; to: number; late: number }

/** One voice on the grid. A note that lasts into the next one is cut there. The bars and the sheet music both come from this, so that they agree. */
export function placeMelody(notes: readonly DetectedNote[], bpm: number, notation: Pick<Notation, 'time' | 'upbeat'>): Placed[] {
  const lead = leadIn(notation);
  const grid = (s: number) => lead + Math.round(((s - notes[0].start) * bpm) / 15);
  let free = 0;
  return notes.map((n, i) => {
    const own = grid(n.start);
    const at = Math.max(free, own);
    const next = notes[i + 1];
    let to = Math.max(at + 1, grid(n.end));
    if (next) to = Math.min(to, Math.max(at + 1, grid(next.start)));
    free = to;
    return { midi: n.midi, at, to, late: at - own };
  });
}

/**
 * The bars of a melody. It has no beats of its own to follow, so they all have the length that the tempo (quarter notes per minute) gives them. Only
 * where notes are too short for the grid and were moved, a bar starts earlier: when its first note is played.
 */
export function steadyBars(notes: readonly DetectedNote[], bpm: number, notation: Pick<Notation, 'time' | 'upbeat'>): TimeBar[] {
  if (!notes.length) return [];
  const step = 15 / bpm;
  const zero = notes[0].start - leadIn(notation) * step;
  const placed = placeMelody(notes, bpm, notation);
  const size = metreOf(notation.time).sixteenths;
  const starts: number[] = [];
  let k = 0;
  for (let i = 0; i <= Math.ceil(placed[placed.length - 1].to / size); i++) {
    while (k < placed.length - 1 && placed[k].at < i * size) k++;
    starts.push(Math.max(starts[i - 1] ?? -Infinity, zero + (i * size - placed[k].late) * step));
  }
  return starts.slice(1).map((end, i) => ({ start: starts[i], end }));
}

/** The bars of a piano recording, where the beats were really heard. `end` is the end of the last one. */
export function heardBars(bars: readonly { time: number }[], end: number): TimeBar[] {
  return bars.map((b, i) => ({ start: b.time, end: bars[i + 1]?.time ?? end }));
}

/** The bar at a time. Before the first bar it is the first, after the last the last; -1 only without bars. */
export function barAt(bars: readonly TimeBar[], seconds: number): number {
  let a = 0;
  let b = bars.length - 1;
  while (a < b) { const m = (a + b + 1) >> 1; if (bars[m].start <= seconds + 1e-6) a = m; else b = m - 1; }
  return b < 0 ? -1 : a;
}

export const MAX_FIFTHS = 6;
const NAMES = ['Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#', 'G#', 'D#'];
/** "E♭ / Cm (3♭)": both keys of a signature (the minor one is three steps up the line of fifths), with letters in every language. */
export function keyLabel(fifths: number): string {
  const name = (i: number) => NAMES[i].replace('b', '♭').replace('#', '♯');
  const signs = fifths ? ` (${Math.abs(fifths)}${fifths > 0 ? '♯' : '♭'})` : '';
  return `${name(fifths + 6)} / ${name(fifths + 9)}m${signs}`;
}
export const KEY_CHOICES: readonly number[] = Array.from({ length: 2 * MAX_FIFTHS + 1 }, (_, i) => i - MAX_FIFTHS);
/** The guessed key, or another signature that a person chose. Of that one it is not known whether it is major or minor. */
export const chosenKey = (guess: Key, fifths: number): Key => (guess.fifths === fifths ? guess : { fifths });

/** A note this long before a bar line was only played early and belongs to the bar. In a short bar that is less, or it would take in the note before. */
export const earlyIn = (bar: TimeBar): number => Math.min(0.08, (bar.end - bar.start) / 24);
/** Where playing from a bar starts. `starts` are the starts of all notes, in order. */
export function startOfBar(bar: TimeBar, starts: readonly number[]): number {
  const early = starts.find((s) => s > bar.start - earlyIn(bar) && s < bar.start);
  return Math.max(0, early ?? bar.start);
}
/** The bar that is heard at a time, when its first notes can come early. */
export function heardBar(bars: readonly TimeBar[], seconds: number): number {
  const i = barAt(bars, seconds);
  const next = bars[i + 1];
  return next && seconds >= next.start - earlyIn(next) ? i + 1 : i;
}

/** Where playing from bar `i` starts. The first bar starts with its first note: what is before it is rest. */
export const placeOfBar = (bars: readonly TimeBar[], i: number, starts: readonly number[]): number => (i ? startOfBar(bars[i], starts) : Math.max(0, (starts[0] ?? 0) - 0.1));

/** The first and the last bar that are repeated, from 0. */
export interface BarRange { first: number; last: number }
/** Shorter than this nothing can be heard. Only bars with no room of their own are. */
const MIN_LOOP = 0.05;
/** The bars as a loop: from bar line to bar line, so that the beat goes on, with the notes that were played a little early for each. */
export function loopOf(bars: readonly TimeBar[], { first, last }: BarRange, starts: readonly number[]): Loop | null {
  const { start } = bars[first];
  const { end } = bars[last];
  const next = bars[last + 1];
  if (end - start < MIN_LOOP) return null;
  return { start, end, from: first ? Math.min(start, startOfBar(bars[first], starts)) : Math.min(start, starts[0] ?? start), to: next ? startOfBar(next, starts) : Infinity };
}
