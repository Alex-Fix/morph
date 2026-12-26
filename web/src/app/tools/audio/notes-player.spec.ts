import { Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeContext } from './notes-player.testing';
import { NotesPlayer, Voice, tone } from './notes-player';

const note = (midi: number, start: number, end: number, velocity = 80) => ({ midi, start, end, velocity });
const OPTIONS = { voice: tone, level: 0.3 };

describe('NotesPlayer', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  function setup() {
    const ctx = new FakeContext();
    const at: (number | null)[] = [];
    return { ctx, at, player: new NotesPlayer((s) => at.push(s), () => ctx.asContext()) };
  }

  it('plans tones a little ahead, skips the silence before the first note and ends by itself', () => {
    const { ctx, at, player } = setup();
    player.play([note(69, 10, 11), note(57, 11, 12), note(60, 20, 21)], OPTIONS);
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
  it('starts in the middle, with the notes that are still held', () => {
    const { ctx, at, player } = setup();
    const voice = vi.fn(() => 0) as unknown as Mock<Voice>;
    player.play([note(40, 0, 6), note(50, 1, 2), note(60, 5, 6), note(62, 5.5, 6)], { voice, level: 1, from: 5 });
    expect(at[0]).toBe(5);
    expect(voice.mock.calls.map((c) => c[2].midi)).toEqual([40, 60, 62]);
    const [held, next] = voice.mock.calls.map((c) => c[3]);
    expect(held.from).toBeCloseTo(0.1);
    expect(held.into).toBeCloseTo(5);
    expect(held.to).toBeCloseTo(1.1);
    expect(next.from).toBeCloseTo(0.1);
    expect(next.into).toBeCloseTo(0);
    ctx.currentTime = 0;
  });
  it('plays faster with the same pitch', () => {
    const { ctx, at, player } = setup();
    player.play([note(69, 0, 1), note(69, 4, 6)], { ...OPTIONS, rate: 2 });
    expect(ctx.tones.map((t) => t.hz)).toEqual([440, 440]);
    expect(ctx.tones[1].from - ctx.tones[0].from).toBeCloseTo(2);
    expect(ctx.tones[1].to - ctx.tones[1].from).toBeCloseTo(1);
    ctx.currentTime = 1.1;
    vi.advanceTimersByTime(20);
    expect(at.at(-1)).toBeCloseTo(2);
  });
  it('plays a strong key louder', () => {
    const { ctx, player } = setup();
    player.play([note(60, 0, 1, 20), note(60, 1, 2, 120)], OPTIONS);
    const [soft, loud] = ctx.gains.slice(1).map((g) => Math.max(...g.map((x) => x[1])));
    expect(loud).toBeGreaterThan(2 * soft);
  });
  it('lets the last strings ring, but says that it is over', () => {
    const { ctx, at, player } = setup();
    player.play([note(100, 0, 1)], { voice: () => 4, level: 1 });
    ctx.currentTime = 1.5;
    vi.advanceTimersByTime(400);
    expect(at.at(-1)).toBeNull();
    expect(player.now()).toBeNull();
    expect(ctx.nodes[0].disconnect).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2400);
    expect(ctx.nodes[0].disconnect).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    expect(ctx.nodes[0].disconnect).toHaveBeenCalled();
    // Stop, or another play, does not wait for them.
    player.play([note(100, 0, 1)], { voice: () => 99, level: 1 });
    ctx.currentTime = 5;
    vi.advanceTimersByTime(400);
    player.stop();
    expect(ctx.nodes[1].disconnect).toHaveBeenCalled();
  });
  it('knows its place while the screen stands still', () => {
    const { ctx, player } = setup();
    vi.stubGlobal('requestAnimationFrame', () => 0);
    player.play([note(60, 0, 20)], { ...OPTIONS, rate: 2 });
    ctx.currentTime = 5.1;
    expect(player.now()).toBeCloseTo(10);
    player.stop();
    expect(player.now()).toBeNull();
    vi.unstubAllGlobals();
  });
  it('limits hard: a soft knee of 30 dB would let full chords through', () => {
    const { ctx, player } = setup();
    player.wake();
    expect(ctx.limiter.knee.value).toBe(0);
    expect(ctx.limiter.ratio.value).toBeGreaterThanOrEqual(20);
  });
  it('stops at once and does not plan more', () => {
    const { ctx, at, player } = setup();
    player.play([note(60, 0, 1), note(60, 8, 9)], OPTIONS);
    player.stop();
    ctx.currentTime = 8;
    vi.advanceTimersByTime(1000);
    expect(ctx.tones).toHaveLength(1);
    expect(at.at(-1)).toBeNull();
  });
  it('does nothing without notes', () => {
    const make = vi.fn();
    new NotesPlayer(() => undefined, make).play([], OPTIONS);
    expect(make).not.toHaveBeenCalled();
  });
});
