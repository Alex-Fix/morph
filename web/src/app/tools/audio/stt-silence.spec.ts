import { describe, expect, it } from 'vitest';
import { WHISPER_RATE } from './stt-audio';
import { allSilent, dropInSilence, isSilentLevel, level, silentBlocks } from './stt-silence';

const R = WHISPER_RATE;
const tone = (seconds: number, amp: number) => Float32Array.from({ length: seconds * R }, (_, i) => amp * Math.sin(i / 7));
const cat = (...parts: Float32Array[]) => { const o = new Float32Array(parts.reduce((n, p) => n + p.length, 0)); let k = 0; for (const p of parts) { o.set(p, k); k += p.length; } return o; };

describe('level and silence', () => {
  it('measures rms and peak', () => {
    const l = level(Float32Array.from([0.5, -0.5, 0.5, -0.5]));
    expect(l.rms).toBeCloseTo(0.5);
    expect(l.peak).toBe(0.5);
    expect(level(new Float32Array(0))).toEqual({ rms: 0, peak: 0 });
  });
  it('calls digital silence and a faint hiss silent, and speech or quiet speech not', () => {
    expect(isSilentLevel(level(new Float32Array(R)))).toBe(true);
    expect(isSilentLevel(level(tone(1, 0.0005)))).toBe(true);
    expect(isSilentLevel(level(tone(1, 0.02)))).toBe(false); // very quiet speech is about this
    expect(isSilentLevel(level(tone(1, 0.3)))).toBe(false);
  });
  it('flags each second', () => {
    const b = silentBlocks(cat(new Float32Array(2 * R), tone(1, 0.2), new Float32Array(R / 2)));
    expect(b).toEqual([true, true, false, true]);
    expect(allSilent(b)).toBe(false);
    expect(allSilent(silentBlocks(new Float32Array(5 * R)))).toBe(true);
    expect(allSilent(silentBlocks(new Float32Array(0)))).toBe(true);
  });
});

describe('dropInSilence', () => {
  const blocks = [false, false, true, true, true, false]; // sound 0-2 s, silence 2-5 s, sound 5-6 s
  const seg = (start: number, end: number) => ({ start, end, text: `${start}` });
  it('removes pieces inside silence and keeps those touching sound', () => {
    const out = dropInSilence([seg(0, 2), seg(2.2, 4.8), seg(4.5, 5.5), seg(5, 6)], blocks);
    expect(out.map((s) => s.start)).toEqual([0, 4.5, 5]);
  });
  it('takes the start of the selection into account and keeps pieces outside the known sound', () => {
    expect(dropInSilence([seg(102.2, 104.8)], blocks, 100)).toEqual([]);
    expect(dropInSilence([seg(50, 51)], blocks, 0)).toHaveLength(1);
  });
});
