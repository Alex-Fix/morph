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
  it('puts the notes in the order they start', () => {
    expect(soundOf([...NOTES].reverse(), options({})).map((n) => n.start)).toEqual([0, 0.5, 1.5]);
  });
});
