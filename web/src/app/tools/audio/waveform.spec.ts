import { describe, expect, it } from 'vitest';
import { clampEnd, clampHandle, clampStart, decodedBytes, within, computePeaks, displayGain, formatClock, keyTime, minGap, nearestHandle, timeToX, tooLargeForWaveform, xToTime } from './waveform';
import { parseTime } from './audio-format';

describe('computePeaks', () => {
  it('finds the lowest and highest sample per bucket over all channels', () => {
    const left = Float32Array.from([0.1, 0.5, -0.2, 0.3, -0.9, 0.0, 0.2, 0.2]);
    const right = Float32Array.from([0, 0, 0, -0.6, 0, 0, 0, 0.7]);
    const p = computePeaks([left, right], 4);
    expect(Array.from(p.max).map((v) => +v.toFixed(2))).toEqual([0.5, 0.3, 0, 0.7]);
    expect(Array.from(p.min).map((v) => +v.toFixed(2))).toEqual([0, -0.6, -0.9, 0]);
  });
  it('handles fewer samples than buckets and empty input', () => {
    expect(computePeaks([Float32Array.from([0.4])], 5).max.length).toBe(5);
    expect(Array.from(computePeaks([], 3).max)).toEqual([0, 0, 0]);
  });
  it('scales quiet sound up, but not silence', () => {
    expect(displayGain(computePeaks([Float32Array.from([0.25, -0.1])], 2))).toBeCloseTo(4);
    expect(displayGain(computePeaks([Float32Array.from([0.001])], 1))).toBe(8);
    expect(displayGain(computePeaks([new Float32Array(10)], 2))).toBe(1);
  });
});

describe('time and position', () => {
  it('maps both ways and clamps', () => {
    expect(timeToX(30, 120, 600)).toBe(150);
    expect(timeToX(500, 120, 600)).toBe(600);
    expect(timeToX(-5, 120, 600)).toBe(0);
    expect(timeToX(5, 0, 600)).toBe(0);
    expect(xToTime(150, 600, 120)).toBe(30);
    expect(xToTime(-20, 600, 120)).toBe(0);
    expect(xToTime(900, 600, 120)).toBe(120);
    expect(xToTime(10, 0, 120)).toBe(0);
  });
  it('keeps a small gap between the handles', () => {
    expect(minGap(100)).toBe(0.1);
    expect(minGap(0.1)).toBe(0.05);
    const gap = minGap(100);
    expect(clampStart(98, 10, 50, gap)).toBeCloseTo(49.9);
    expect(clampStart(-3, 10, 50, gap)).toBe(0);
    expect(clampEnd(10, 90, 50, 100, gap)).toBeCloseTo(50.1);
    expect(clampEnd(300, 90, 50, 100, gap)).toBe(100);
  });
  it('never moves a handle against the direction asked', () => {
    // Start 4, end 4.1 on a 10 s file: Start cannot go right, and must not jump left.
    expect(clampStart(5, 4, 4.1, 0.1)).toBe(4);
    expect(clampStart(3, 4, 4.1, 0.1)).toBe(3);
    // End already left of its range: moving left stays, moving right is allowed up to the limit.
    expect(clampEnd(839, 840, 840, 900, 0.1)).toBe(840);
    expect(clampEnd(841, 840, 840, 900, 0.1)).toBe(841);
    expect(clampHandle(5, 8, 0, 3)).toBe(3);
    expect(clampHandle(9, 8, 0, 3)).toBe(8);
    expect(clampHandle(2, 8, 0, 3)).toBe(2);
  });
  it('keeps aria values inside the range', () => {
    expect(within(12, 0, 5)).toBe(5);
    expect(within(-1, 0, 5)).toBe(0);
    expect(within(3, 6, 2)).toBe(3);
  });
  it('picks the nearest handle', () => {
    expect(nearestHandle(5, 10, 50)).toBe('start');
    expect(nearestHandle(20, 10, 50)).toBe('start');
    expect(nearestHandle(40, 10, 50)).toBe('end');
    expect(nearestHandle(90, 10, 50)).toBe('end');
  });
  it('limits what gets a picture', () => {
    expect(tooLargeForWaveform(10e6, 600)).toBe(false);
    expect(tooLargeForWaveform(151 * 1024 * 1024, null)).toBe(true);
    expect(tooLargeForWaveform(10e6, 7201)).toBe(true);
    expect(tooLargeForWaveform(10e6, null)).toBe(false);
    expect(tooLargeForWaveform(41 * 1024 * 1024, null)).toBe(true);
    // 600 MB of decoded sound: 22.05 kHz stereo is about 56 minutes, 48 kHz about 26 minutes.
    expect(decodedBytes(3600, 22050, 2)).toBeGreaterThan(600 * 1024 * 1024);
    expect(tooLargeForWaveform(10e6, 3000, 22050, 2)).toBe(false);
    expect(tooLargeForWaveform(10e6, 3600, 22050, 2)).toBe(true);
    expect(tooLargeForWaveform(10e6, 2000, 48000, 2)).toBe(true);
  });
});

describe('keys', () => {
  it('steps by 1 s, 10 s with Shift, and jumps to the ends', () => {
    expect(keyTime('ArrowRight', false, 10, 0, 100)).toBe(11);
    expect(keyTime('ArrowLeft', true, 10, 0, 100)).toBe(0);
    expect(keyTime('ArrowUp', true, 95, 0, 100)).toBe(100);
    expect(keyTime('Home', false, 10, 3, 100)).toBe(3);
    expect(keyTime('End', false, 10, 3, 90)).toBe(90);
    expect(keyTime('Tab', false, 10, 0, 100)).toBeNull();
  });
  it('uses fine steps for short clips or Alt', () => {
    expect(keyTime('ArrowRight', false, 4, 0, 9.9, true)).toBeCloseTo(4.1);
    expect(keyTime('ArrowLeft', true, 4, 0, 9.9, true)).toBeCloseTo(3);
  });
  it('does not jump the wrong way when the limit is close', () => {
    // Start 4, end 4.1: ArrowRight on Start stays at 4 (never 3.8).
    expect(keyTime('ArrowRight', false, 4, 0, 4, true)).toBe(4);
    // End at 840, start at 830: Shift+Left on End goes to the limit, not to 854.
    expect(keyTime('ArrowLeft', true, 840, 830.1, 900)).toBe(830.1);
  });
});

describe('formatClock', () => {
  it('uses m:ss, h:mm:ss and tenths only when needed', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(12)).toBe('0:12');
    expect(formatClock(47.04)).toBe('0:47');
    expect(formatClock(75.5)).toBe('1:15.5');
    expect(formatClock(3723.5)).toBe('1:02:03.5');
    expect(formatClock(7200)).toBe('2:00:00');
    expect(formatClock(-3)).toBe('0:00');
    expect(formatClock(59.96)).toBe('1:00');
  });
  it('round-trips through parseTime', () => {
    for (const t of [0, 12, 75.5, 3723.5, 599.9]) expect(parseTime(formatClock(t))).toBeCloseTo(t, 5);
  });
});
