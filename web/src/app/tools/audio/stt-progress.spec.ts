import { describe, expect, it } from 'vitest';
import { ProgressTracker, passAdvance, processingSpeed, secondsLeft, shownFraction } from './stt-progress';

const TS = 50364;
const eos = 50257;
const ts = (sec: number) => TS + Math.round(sec / 0.02);

describe('passAdvance', () => {
  it('moves on by the last finished segment', () => {
    // <|0.00|> text <|4.00|><|4.00|> text <|9.00|><|9.00|> more text (no closing pair)
    expect(passAdvance([ts(0), 400, ts(4), ts(4), 500, ts(9), ts(9), 600], TS, eos)).toEqual({ empty: false, seconds: 9 });
  });
  it('consumes the whole window when it ends on a single timestamp or has no pair', () => {
    expect(passAdvance([ts(0), 400, ts(11)], TS, eos).seconds).toBe(30);
    expect(passAdvance([ts(0), 400, ts(5), ts(5), 500, ts(12)], TS, eos).seconds).toBe(30);
    expect(passAdvance([400, 401], TS, eos).seconds).toBe(30);
  });
  it('knows an empty pass, with or without the end token', () => {
    expect(passAdvance([], TS, eos).empty).toBe(true);
    expect(passAdvance([eos], TS, eos).empty).toBe(true);
    expect(passAdvance([ts(0), 400, ts(3), ts(3), 7, eos], TS, eos).seconds).toBe(3);
  });
});

describe('ProgressTracker', () => {
  const full = { empty: false, seconds: 30 };
  it('counts windows of 20 s steps and never reaches 1 before the last pass', () => {
    const t = new ProgressTracker(187);
    expect(t.windows).toBe(9);
    expect(t.fraction).toBe(0);
    for (let i = 0; i < 8; i++) t.pass(full);
    expect(t.current).toBe(9);
    expect(t.fraction).toBeCloseTo(8 / 9);
    t.pass({ empty: false, seconds: 5 });
    expect(t.fraction).toBeLessThan(1);
    t.pass(full);
    expect(t.fraction).toBe(1);
  });
  it('is not fooled by extra passes inside one window (the bug: 15 passes for 9 windows)', () => {
    const t = new ProgressTracker(187);
    // each window takes two passes: 12 s, then the rest
    for (let w = 0; w < 4; w++) { t.pass({ empty: false, seconds: 12 }); expect(t.current).toBe(w + 1); t.pass({ empty: false, seconds: 30 }); }
    expect(t.current).toBe(5);
    expect(t.fraction).toBeCloseTo(4 / 9);
    t.pass({ empty: false, seconds: 15 });
    expect(t.fraction).toBeCloseTo((4 + 0.5) / 9);
  });
  it('treats an empty pass as the end of its window and handles a short last window', () => {
    const t = new ProgressTracker(40);
    expect(t.windows).toBe(2);
    t.pass(full);
    t.pass({ empty: false, seconds: 9.8 }); // the second window is 20 s long
    expect(t.fraction).toBeCloseTo((1 + 9.8 / 20) / 2);
    t.pass({ empty: true, seconds: 0 });
    expect(t.fraction).toBe(1);
  });
  it('ignores passes after the last window', () => {
    const t = new ProgressTracker(10);
    t.pass(full);
    t.pass(full);
    expect(t.fraction).toBe(1);
    expect(t.current).toBe(1);
  });
});

describe('what is shown', () => {
  it('clamps at 99 percent until the result exists', () => {
    expect(shownFraction(1)).toBe(0.99);
    expect(shownFraction(-1)).toBe(0);
    expect(shownFraction(0.4)).toBe(0.4);
  });
  it('estimates the time left, and says nothing too early', () => {
    expect(secondsLeft(0.01, 30000)).toBeNull();
    expect(secondsLeft(0.5, 1000)).toBeNull();
    expect(secondsLeft(0.25, 10000)).toBe(30);
    expect(secondsLeft(0.995, 50000)).toBe(0);
  });
  it('computes speed as sound processed over time waited', () => {
    expect(processingSpeed(0.5, 180, 60000)).toBe(1.5);
    expect(processingSpeed(0, 180, 60000)).toBe(0);
    expect(processingSpeed(0.5, 180, 0)).toBe(0);
  });
});
