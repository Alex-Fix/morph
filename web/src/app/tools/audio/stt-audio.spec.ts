import { describe, expect, it } from 'vitest';
import { MAX_SECONDS, SttInputError, checkInput, decodedBytes, downmixToMono, estimateRemaining, expectedChunks, formatSpan, resample, selectedSeconds, sliceRange, speedFactor } from './stt-audio';
import { AUTO_LANGUAGE, SPOKEN_LANGUAGES, isSpokenLanguage, languageForJob } from './stt-languages';

describe('downmixToMono', () => {
  it('averages channels', () => {
    expect(Array.from(downmixToMono([new Float32Array([1, 0, -1]), new Float32Array([0, 1, -1])]))).toEqual([0.5, 0.5, -1]);
  });
  it('returns mono as it is and survives nothing or uneven channels', () => {
    const a = new Float32Array([0.1, 0.2]);
    expect(downmixToMono([a])).toBe(a);
    expect(downmixToMono([]).length).toBe(0);
    expect(Array.from(downmixToMono([new Float32Array([1, 1]), new Float32Array([1])]))).toEqual([1, 0.5]);
  });
});

describe('resample', () => {
  it('keeps the sound when the rate is already right', () => {
    const a = new Float32Array([1, 2, 3]);
    expect(resample(a, 16000)).toBe(a);
  });
  it('halves 32 kHz exactly by averaging pairs', () => {
    expect(Array.from(resample(new Float32Array([0, 2, 4, 6, 8, 10]), 32000, 16000))).toEqual([1, 5, 9]);
  });
  it('gives the right length for 44.1 and 48 kHz', () => {
    expect(resample(new Float32Array(44100), 44100).length).toBe(16000);
    expect(resample(new Float32Array(48000 * 3), 48000).length).toBe(48000);
  });
  it('keeps the level of a constant signal when going down and up', () => {
    const down = resample(new Float32Array(44100).fill(0.5), 44100);
    expect(Math.max(...down)).toBeCloseTo(0.5, 5);
    expect(Math.min(...down)).toBeCloseTo(0.5, 5);
    const up = resample(new Float32Array(800).fill(0.25), 8000);
    expect(up.length).toBe(1600);
    expect(up.every((v) => Math.abs(v - 0.25) < 1e-6)).toBe(true);
  });
  it('interpolates when going up and rejects bad rates', () => {
    expect(Array.from(resample(new Float32Array([0, 1]), 8000, 16000))).toEqual([0, 0.5, 1, 1]);
    expect(() => resample(new Float32Array(1), 0)).toThrow(RangeError);
    expect(resample(new Float32Array(0), 8000).length).toBe(0);
  });
});

describe('sliceRange and selectedSeconds', () => {
  const s = new Float32Array(16000 * 10).map((_, i) => i);
  it('cuts the selected part as a view', () => {
    const r = sliceRange(s, 16000, 2, 4);
    expect(r.length).toBe(32000);
    expect(r[0]).toBe(32000);
    expect(r.buffer).toBe(s.buffer);
  });
  it('treats null as the whole file and clamps', () => {
    expect(sliceRange(s, 16000, null, null).length).toBe(s.length);
    expect(sliceRange(s, 16000, 8, 99).length).toBe(32000);
    expect(sliceRange(s, 16000, 9, 3).length).toBe(0);
    expect(sliceRange(s, 16000, -4, 1).length).toBe(16000);
  });
  it('counts the selected seconds', () => {
    expect(selectedSeconds(100, 10, 40)).toBe(30);
    expect(selectedSeconds(100, null, null)).toBe(100);
    expect(selectedSeconds(100, 120, null)).toBe(0);
  });
});

describe('limits', () => {
  it('accepts normal files and refuses the extremes with a message', () => {
    expect(() => checkInput(5e6, 300)).not.toThrow();
    expect(() => checkInput(5e6, null)).not.toThrow();
    expect(() => checkInput(5e6, MAX_SECONDS)).not.toThrow();
    expect(() => checkInput(0, 10)).toThrow(SttInputError);
    expect(() => checkInput(5e6, MAX_SECONDS + 1)).toThrow(/longer than 2 hours/);
    expect(() => checkInput(2e9, 10)).toThrow(/too large/);
    try { checkInput(5e6, 3 * 3600); } catch (e) { expect((e as SttInputError).kind).toBe('too-long'); }
  });
  it('computes decoded sizes', () => {
    expect(decodedBytes(60, 2, 16000)).toBe(60 * 16000 * 4 * 2);
  });
});

describe('chunk math', () => {
  it('matches the windows the library runs (30 s, 5 s overlap, so 20 s steps)', () => {
    expect(expectedChunks(5)).toBe(1);
    expect(expectedChunks(30)).toBe(1);
    expect(expectedChunks(31)).toBe(2);
    expect(expectedChunks(50)).toBe(2);
    expect(expectedChunks(50.1)).toBe(3);
    expect(expectedChunks(180)).toBe(9);
  });
  it('estimates the time left', () => {
    expect(estimateRemaining(0, 5, 1000)).toBeNull();
    expect(estimateRemaining(2, 6, 20000)).toBe(40);
    expect(estimateRemaining(6, 6, 20000)).toBe(0);
  });
  it('formats spans and speed', () => {
    expect(formatSpan(42)).toBe('42 s');
    expect(formatSpan(190)).toBe('3 min 10 s');
    expect(formatSpan(3900)).toBe('1 h 05 min');
    expect(speedFactor(30, 10000)).toBe(3);
    expect(speedFactor(30, 0)).toBe(0);
  });
});

describe('languages', () => {
  it('lists about 25 or more, each with its own name and a unique code', () => {
    expect(SPOKEN_LANGUAGES.length).toBeGreaterThanOrEqual(25);
    expect(new Set(SPOKEN_LANGUAGES.map((l) => l.code)).size).toBe(SPOKEN_LANGUAGES.length);
    expect(SPOKEN_LANGUAGES.find((l) => l.code === 'pl')?.name).toBe('Polski');
    expect(SPOKEN_LANGUAGES.find((l) => l.code === 'uk')?.name).toBe('Українська');
    expect(SPOKEN_LANGUAGES.every((l) => /^[a-z]{2}$/.test(l.code))).toBe(true);
  });
  it('turns the choice into a job value', () => {
    expect(languageForJob(AUTO_LANGUAGE)).toBeNull();
    expect(languageForJob('de')).toBe('de');
    expect(languageForJob('xx')).toBeNull();
    expect(isSpokenLanguage('__proto__')).toBe(false);
  });
});
