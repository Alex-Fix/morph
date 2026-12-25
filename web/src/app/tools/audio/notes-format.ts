import { DetectedNote } from './notes-segment';

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
/** "C#4": letters in every language, and C4 for middle C. */
export const noteName = (midi: number): string => `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;

export const range = (notes: readonly DetectedNote[]): { low: number; high: number } =>
  notes.reduce((r, n) => ({ low: Math.min(r.low, n.midi), high: Math.max(r.high, n.midi) }), { low: 127, high: 0 });

/** "1:02.35", in hundredths, because notes start closer together than a tenth of a second. */
export function noteTime(seconds: number): string {
  const h = Math.max(0, Math.round(seconds * 100));
  return `${Math.floor(h / 6000)}:${String(Math.floor((h % 6000) / 100)).padStart(2, '0')}.${String(h % 100).padStart(2, '0')}`;
}
export const noteLength = (n: DetectedNote): string => (n.end - n.start).toFixed(2);

/** The list as text with tabs between the columns; `offset` is where the analysed part starts in the file. */
export function toList(notes: readonly DetectedNote[], head: readonly [string, string, string], offset = 0): string {
  return [head.join('\t'), ...notes.map((n) => [noteTime(n.start + offset), noteLength(n), noteName(n.midi)].join('\t'))].join('\n') + '\n';
}

export function notesFileName(inputName: string, ext: 'txt' | 'mid' | 'musicxml' | 'pdf'): string {
  return `${notesTitle(inputName) || 'audio'}.${ext}`;
}

/** The name of the recording, for the top of the PDF. */
export function notesTitle(inputName: string): string {
  const dot = inputName.lastIndexOf('.');
  return (dot > 0 ? inputName.slice(0, dot) : inputName).trim();
}

export interface Roll {
  width: number;
  height: number;
  /** One rectangle per note. */
  bars: { x: number; y: number; w: number }[];
  /** A line at every C, with its name. */
  lines: { y: number; name: string }[];
  /** Every few seconds. `x` is where the label starts. */
  marks: { x: number; label: string }[];
}
export const ROLL_ROW = 8;
const ROLL_SECOND = 56;
const ROLL_FOOT = 20;

/** Where everything in the piano roll goes, in pixels. It starts at the start of the analysed part. */
export function rollOf(notes: readonly DetectedNote[], seconds: number, offset = 0): Roll {
  let { low, high } = range(notes);
  // At least an octave and a half, so a few notes do not make a flat strip.
  const extra = Math.max(4, 18 - (high - low));
  low -= Math.floor(extra / 2);
  high += Math.ceil(extra / 2);
  const y = (midi: number) => (high - midi) * ROLL_ROW;
  const inner = (high - low + 1) * ROLL_ROW;
  const lines: Roll['lines'] = [];
  for (let m = Math.ceil(low / 12) * 12; m <= high; m += 12) lines.push({ y: y(m) + ROLL_ROW, name: noteName(m) });
  const marks: Roll['marks'] = [];
  for (let s = Math.ceil(offset / 5) * 5; s < offset + seconds; s += 5) marks.push({ x: (s - offset) * ROLL_SECOND, label: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` });
  return {
    width: Math.ceil(seconds * ROLL_SECOND), height: inner + ROLL_FOOT, lines, marks,
    bars: notes.map((n) => ({ x: n.start * ROLL_SECOND, y: y(n.midi), w: Math.max(3, (n.end - n.start) * ROLL_SECOND - 1) })),
  };
}
export const rollX = (seconds: number): number => seconds * ROLL_SECOND;
