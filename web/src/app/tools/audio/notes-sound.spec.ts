import { describe, expect, it } from 'vitest';
import { STRENGTHS, SoundOptions, soundOf } from './notes-sound';

const NOTES = [{ midi: 60, start: 0, end: 0.4, velocity: 30 }, { midi: 64, start: 0.5, end: 1.2, velocity: 90 }, { midi: 60, start: 1.5, end: 1.8, velocity: 60 }];
const options = (o: Partial<SoundOptions>): SoundOptions => ({ dynamics: 'recorded', pedal: 'recorded', pedals: [], bars: [], ...o });

describe('soundOf', () => {
  it('keeps the recorded loudness, or gives every note the same', () => {
    expect(soundOf(NOTES, options({})).map((n) => n.velocity)).toEqual([30, 90, 60]);
    expect(soundOf(NOTES, options({ dynamics: 'p' })).map((n) => n.velocity)).toEqual([45, 45, 45]);
    expect(soundOf([{ midi: 60, start: 0, end: 1 }], options({}))[0].velocity).toBe(STRENGTHS.mf);
    expect(STRENGTHS.p < STRENGTHS.mp && STRENGTHS.mp < STRENGTHS.mf && STRENGTHS.mf < STRENGTHS.f).toBe(true);
  });
  it('holds a sound until the pedal comes up, or the same key is played again', () => {
    expect(soundOf(NOTES, options({ pedals: [{ start: 0.2, end: 3 }] })).map((n) => n.end)).toEqual([1.5, 3, 3]);
    // The pedal goes down after the key came up: too late.
    expect(soundOf(NOTES, options({ pedals: [{ start: 0.45, end: 3 }] })).map((n) => n.end)).toEqual([0.4, 3, 3]);
    expect(soundOf(NOTES, options({ pedal: 'off', pedals: [{ start: 0.2, end: 3 }] })).map((n) => n.end)).toEqual([0.4, 1.2, 1.8]);
  });
  it('changes the pedal at every bar line', () => {
    const bars = [{ start: 0, end: 1 }, { start: 1, end: 2 }];
    expect(soundOf(NOTES, options({ pedal: 'bars', bars })).map((n) => n.end)).toEqual([1, 2, 2]);
  });
  it('does not carry a note that ends at a bar line through the next bar', () => {
    const bars = [{ start: 0, end: 2 }, { start: 2, end: 4 }];
    const end = (start: number, stop: number) => soundOf([{ midi: 60, start, end: stop }], options({ pedal: 'bars', bars }))[0].end;
    expect(end(1.5, 2)).toBe(2);
    expect(end(1.5, 2.1)).toBe(2); // tied to the next note
    expect(end(1.5, 1.9)).toBe(2);
    expect(end(1.5, 2.4)).toBe(4); // really held into the next bar
    expect(end(1.95, 2.05)).toBe(4); // a short note of the next bar, played early
    expect(end(2, 2.1)).toBe(4);
    expect(end(3.5, 4)).toBe(4); // the end of the last bar
  });
  it('puts the notes in the order they start', () => {
    expect(soundOf([...NOTES].reverse(), options({})).map((n) => n.start)).toEqual([0, 0.5, 1.5]);
  });
});
