import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NotesPlayer } from './notes-player';

/** Enough of the Web Audio API to see when tones are planned. */
class FakeContext {
  currentTime = 0;
  destination = {};
  tones: { from: number; to: number; hz: number }[] = [];
  resume = async () => undefined;
  close = vi.fn(async () => undefined);
  createGain() { return { gain: { value: 1, setValueAtTime: () => undefined, linearRampToValueAtTime: () => undefined }, connect: (x: unknown) => x, disconnect: vi.fn() }; }
  createOscillator() {
    const tone = { from: 0, to: 0, hz: 0 };
    this.tones.push(tone);
    return { type: '', frequency: { set value(v: number) { tone.hz = v; } }, connect: (x: unknown) => x, start: (t: number) => { tone.from = t; }, stop: (t: number) => { tone.to = t; } };
  }
}

describe('NotesPlayer', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('plans tones a little ahead, skips the silence before the first note and ends by itself', () => {
    const ctx = new FakeContext();
    const at: (number | null)[] = [];
    const player = new NotesPlayer((s) => at.push(s), () => ctx as unknown as AudioContext);
    player.play([{ start: 10, end: 11, midi: 69 }, { start: 11, end: 12, midi: 57 }, { start: 20, end: 21, midi: 60 }]);
    expect(ctx.tones).toHaveLength(2);
    expect(ctx.tones[0].from).toBeCloseTo(0.2);
    expect(ctx.tones[0].hz).toBeCloseTo(440);
    expect(ctx.tones[1].hz).toBeCloseTo(220);
    ctx.currentTime = 9;
    vi.advanceTimersByTime(400);
    expect(ctx.tones).toHaveLength(3);
    expect(at.at(-1)).not.toBeNull();
    ctx.currentTime = 12;
    vi.advanceTimersByTime(400);
    expect(at.at(-1)).toBeNull();
    player.dispose();
    expect(ctx.close).toHaveBeenCalled();
  });
  it('stops at once and does not plan more', () => {
    const ctx = new FakeContext();
    const at: (number | null)[] = [];
    const player = new NotesPlayer((s) => at.push(s), () => ctx as unknown as AudioContext);
    player.play([{ start: 0, end: 1, midi: 60 }, { start: 8, end: 9, midi: 60 }]);
    player.stop();
    ctx.currentTime = 8;
    vi.advanceTimersByTime(1000);
    expect(ctx.tones).toHaveLength(1);
    expect(at.at(-1)).toBeNull();
  });
  it('does nothing without notes', () => {
    const make = vi.fn();
    new NotesPlayer(() => undefined, make).play([]);
    expect(make).not.toHaveBeenCalled();
  });
});
