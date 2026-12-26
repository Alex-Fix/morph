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
  describe('repeating', () => {
    const loop = { start: 2, end: 4, from: 2, to: 4 };
    /** When each note starts, by its pitch, over ten seconds. */
    function run(notes: ReturnType<typeof note>[], options: Partial<Parameters<NotesPlayer['play']>[1]>, seconds = 10) {
      const { ctx, at, player } = setup();
      const starts: [midi: number, from: number, to: number, into: number][] = [];
      player.play(notes, { voice: (_c, _o, n, t) => { starts.push([n.midi, +t.from.toFixed(3), +t.to.toFixed(3), +t.into.toFixed(3)]); return t.to; }, level: 1, ...options });
      const places: number[] = [];
      for (let t = 0.1; t < seconds; t += 0.1) { ctx.currentTime = t; places.push(player.now()!); vi.advanceTimersByTime(400); }
      return { ctx, at, player, starts, places };
    }
    const four = [note(1, 1, 2), note(60, 2, 3), note(62, 3, 4), note(99, 4, 5)];

    it('goes on without a gap: the same beat across the end of the repeated part', () => {
      const { starts, places, at } = run(four, { from: 2, loop });
      expect(starts.slice(0, 5)).toEqual([[60, 0.1, 1.1, 0], [62, 1.1, 2.1, 0], [60, 2.1, 3.1, 0], [62, 3.1, 4.1, 0], [60, 4.1, 5.1, 0]]);
      expect(starts.every(([midi]) => midi !== 1 && midi !== 99)).toBe(true);
      expect(places.every((p) => p >= 2 && p < 4)).toBe(true);
      expect(places[29]).toBeCloseTo(2.9);
      expect(at).not.toContain(null);
    });
    it('keeps the beat at another speed', () => {
      const { starts } = run(four, { from: 2, loop, rate: 2 });
      expect(starts.slice(0, 4).map((s) => s[1])).toEqual([0.1, 0.6, 1.1, 1.6]);
    });
    it('plays a note that comes a little before its bar line at that distance, also over the end', () => {
      const { starts } = run([note(60, 1.95, 3), note(62, 3, 4), note(99, 3.96, 5)], { from: 1.95, loop: { ...loop, from: 1.95, to: 3.96 } });
      expect(starts.slice(0, 4).map((s) => [s[0], s[1]])).toEqual([[60, 0.1], [62, 1.15], [60, 2.1], [62, 3.15]]);
    });
    it('cuts what sounds over the end, and has what is held into the start each time', () => {
      const { starts } = run([note(40, 0, 2.5), note(60, 3, 9)], { from: 2, loop });
      expect(starts.slice(0, 4)).toEqual([[40, 0.1, 0.6, 2], [60, 1.1, 2.1, 0], [40, 2.1, 2.6, 2], [60, 3.1, 4.1, 0]]);
    });
    it('starts in the middle, and at the beginning when the place is outside', () => {
      expect(run(four, { from: 3.5, loop }).starts.slice(0, 2)).toEqual([[62, 0.1, 0.6, 0.5], [60, 0.6, 1.6, 0]]);
      for (const from of [undefined, 0.5, 7]) expect(run(four, { from, loop }).starts[0]).toEqual([60, 0.1, 1.1, 0]);
    });
    it('starts with the first note, but goes round with the rests before it', () => {
      const { starts } = run([note(60, 3, 4)], { loop });
      expect(starts.slice(0, 3).map((s) => s[1])).toEqual([0.2, 2.2, 4.2]);
    });
    it('goes round through silent bars too', () => {
      const { starts, places } = run([note(1, 0, 1), note(99, 8, 9)], { loop });
      expect(starts).toEqual([]);
      expect(places.at(-1)).toBeLessThan(4);
    });
  });
  it('does nothing without notes', () => {
    const make = vi.fn();
    new NotesPlayer(() => undefined, make).play([], OPTIONS);
    expect(make).not.toHaveBeenCalled();
  });
});
