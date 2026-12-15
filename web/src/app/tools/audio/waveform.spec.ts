import { describe, expect, it } from 'vitest';
import { clampEnd, clampStart, computePeaks, displayGain, formatClock, keyTime, minGap, nearestHandle, timeToX, tooLargeForWaveform, xToTime } from './waveform';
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
  it('keeps a gap between the handles', () => {
    const gap = minGap(100, 400);
    expect(gap).toBeCloseTo(6);
    expect(minGap(2, 400)).toBe(0.2);
    expect(minGap(0.2, 400)).toBe(0.1);
    expect(clampStart(98, 50, gap)).toBeCloseTo(44);
    expect(clampStart(-3, 50, gap)).toBe(0);
    expect(clampEnd(10, 50, 100, gap)).toBeCloseTo(56);
    expect(clampEnd(300, 50, 100, gap)).toBe(100);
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
