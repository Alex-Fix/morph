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

/** The bars of a melody. It has no beats of its own to follow, so they all have the length that the tempo (quarter notes per minute) gives them. */
export function steadyBars(notes: readonly DetectedNote[], bpm: number, notation: Pick<Notation, 'time' | 'upbeat'>): TimeBar[] {
  if (!notes.length) return [];
  const step = 15 / bpm;
  const lead = leadIn(notation);
  const zero = notes[0].start - lead * step;
  const grid = (s: number) => Math.round((s - notes[0].start) / step);
  const last = lead + notes.reduce((n, x) => Math.max(n, grid(x.start) + 1, grid(x.end)), 1);
  const size = metreOf(notation.time).sixteenths;
  return Array.from({ length: Math.ceil(last / size) }, (_, i) => ({ start: zero + i * size * step, end: zero + (i + 1) * size * step }));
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

/** A note this long before a bar line was only played early and belongs to the bar. */
const EARLY = 0.08;
/** Where playing from a bar starts. `starts` are the starts of all notes, in order. */
export function startOfBar(bar: TimeBar, starts: readonly number[]): number {
  const early = starts.find((s) => s > bar.start - EARLY && s < bar.start);
  return Math.max(0, early ?? bar.start);
}
/** The bar that is heard at a time, when its first notes can come early. */
export const heardBar = (bars: readonly TimeBar[], seconds: number): number => barAt(bars, seconds + EARLY);
