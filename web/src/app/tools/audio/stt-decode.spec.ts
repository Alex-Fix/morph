import { describe, expect, it } from 'vitest';
import { ToolAbortedError } from '../../core/tool-runner/tool-runner';
import { MAX_SECONDS, MAX_UNKNOWN_LENGTH_BYTES, SttInputError, checkDecoded, checkInput } from './stt-audio';
import { abortable, prepareSelection } from './stt-decode';

describe('prepareSelection', () => {
  const ramp = (n: number) => Float32Array.from({ length: n }, (_, i) => i);
  it('mixes and cuts only the selection, giving a buffer of its own', () => {
    const l = ramp(32000).fill(1);
    const r = ramp(32000).fill(-1);
    const out = prepareSelection({ data: [l, r], rate: 16000 }, 0.5, 1);
    expect(out.length).toBe(8000);
    expect(out.every((v) => v === 0)).toBe(true);
    expect(out.buffer.byteLength).toBe(8000 * 4); // not a view of the whole decoded sound
  });
  it('copies a mono selection that needs no conversion, so the decoded sound can be released', () => {
    const ch = ramp(48000);
    const out = prepareSelection({ data: [ch], rate: 16000 }, 1, 2);
    expect(out.buffer).not.toBe(ch.buffer);
    expect(out[0]).toBe(16000);
    expect(out.length).toBe(16000);
  });
  it('converts other rates after cutting', () => {
    const out = prepareSelection({ data: [new Float32Array(44100 * 4).fill(0.25)], rate: 44100 }, 1, 3);
    expect(out.length).toBe(32000);
    expect(out[100]).toBeCloseTo(0.25, 5);
  });
  it('handles no selection', () => {
    expect(prepareSelection({ data: [new Float32Array(16000)], rate: 16000 }, null, null).length).toBe(16000);
  });
});

describe('abortable', () => {
  it('passes the result through', async () => {
    expect(await abortable(Promise.resolve(5), new AbortController().signal)).toBe(5);
    expect(await abortable(Promise.resolve(6))).toBe(6);
  });
  it('rejects at once on cancel, even while the work goes on', async () => {
    const ctrl = new AbortController();
    const never = new Promise<number>(() => undefined);
    const p = abortable(never, ctrl.signal);
    ctrl.abort();
    await expect(p).rejects.toBeInstanceOf(ToolAbortedError);
    await expect(abortable(Promise.resolve(1), ctrl.signal)).rejects.toBeInstanceOf(ToolAbortedError);
  });
  it('passes errors through', async () => {
    await expect(abortable(Promise.reject(new Error('x')), new AbortController().signal)).rejects.toThrow('x');
  });
});

describe('memory limits', () => {
  it('refuses a decoded buffer that is too long or too big, by its real size', () => {
    expect(() => checkDecoded(60 * 16000, 2, 16000)).not.toThrow();
    expect(() => checkDecoded((MAX_SECONDS + 1) * 16000, 1, 16000)).toThrow(SttInputError);
    expect(() => checkDecoded(MAX_SECONDS * 44100, 2, 44100)).toThrow(/longer than 2 hours|Select a shorter/);
    expect(() => checkDecoded(1.2e8, 6, 48000)).toThrow(SttInputError); // 1.2e8 frames x 6 channels x 4 bytes is far over the cap
  });
  it('caps big files, and smaller ones when the length is unknown', () => {
    expect(() => checkInput(250e6, 600)).not.toThrow();
    expect(() => checkInput(350e6, 600)).toThrow(/too large/);
    expect(() => checkInput(MAX_UNKNOWN_LENGTH_BYTES - 1, null)).not.toThrow();
    expect(() => checkInput(MAX_UNKNOWN_LENGTH_BYTES + 1, null)).toThrow(/too large/);
  });
});
