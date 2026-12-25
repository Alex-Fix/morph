import { Metre, metreOf } from './notes-bars';
import { DetectedNote } from './notes-segment';
import { Key } from './piano-key';
import { PedalPress } from './piano-notes';

const TICKS = 480;
const vlq = (v: number): number[] => { const b = [v & 127]; while ((v >>= 7)) b.unshift((v & 127) | 128); return b; };
const u32 = (v: number): number[] => [v >>> 24, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];

const PEDAL = 64;
/** How hard a key is pressed when nobody measured it. */
const PLAIN = 80;

/** A Standard MIDI File with one track. It plays with the timing of the recording at any `bpm`; the tempo only sets where the beats lie. */
export function toMidi(notes: readonly (DetectedNote & { velocity?: number })[], bpm: number, pedals: readonly PedalPress[] = [], metre: Pick<Metre, 'top' | 'bottom' | 'compound'> = metreOf('4/4'), key: Key = { fifths: 0 }): Uint8Array<ArrayBuffer> {
  const tick = (s: number) => Math.round((s * bpm * TICKS) / 60);
  // [tick, order: what ends, then the pedal, then what starts, status, note, velocity]
  const events: [number, number, number, number, number][] = [];
  for (const n of notes) {
    const on = tick(n.start);
    events.push([on, 2, 0x90, n.midi, n.velocity ?? PLAIN], [Math.max(on + 1, tick(n.end)), 0, 0x80, n.midi, 0]);
  }
  for (const p of pedals) events.push([tick(p.start), 1, 0xb0, PEDAL, 127], [Math.max(tick(p.start) + 1, tick(p.end)), 0, 0xb0, PEDAL, 0]);
  events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const us = Math.round(60e6 / bpm);
  const track = [0, 0xff, 0x51, 3, us >> 16, (us >> 8) & 255, us & 255, 0, 0xff, 0x58, 4, metre.top, Math.log2(metre.bottom), metre.compound ? 36 : 24, 8,
    0, 0xff, 0x59, 2, key.fifths & 255, key.mode === 'minor' ? 1 : 0];
  let last = 0;
  for (const [t, , ...message] of events) { track.push(...vlq(t - last), ...message); last = t; }
  track.push(0, 0xff, 0x2f, 0);
  return Uint8Array.from([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, TICKS >> 8, TICKS & 255, 0x4d, 0x54, 0x72, 0x6b, ...u32(track.length), ...track]);
}
