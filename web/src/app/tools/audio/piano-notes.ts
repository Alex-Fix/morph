import { DetectedNote } from './notes-segment';

/** A key that was played: seconds, MIDI number and how hard (1 to 127). */
export interface PianoNote extends DetectedNote { velocity: number }
/** The sustain pedal is down, in seconds. */
export interface PedalPress { start: number; end: number }

export const median = (values: readonly number[]): number => { const s = [...values].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };
