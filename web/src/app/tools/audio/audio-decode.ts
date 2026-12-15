import { PEAK_BUCKETS, Peaks, computePeaks, tooLargeForWaveform } from './waveform';

export interface Decoded { ctx: AudioContext; buffer: AudioBuffer; peaks: Peaks }
export type DecodeResult = { kind: 'ok'; decoded: Decoded } | { kind: 'large' } | { kind: 'none' };

type Ctor = new (options?: AudioContextOptions) => AudioContext;
const contextCtor = (): Ctor | null => {
  const w = window as unknown as { AudioContext?: Ctor; webkitAudioContext?: Ctor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
};

/** The length in seconds from the file header, without decoding. Null when the browser cannot tell. */
export function probeDuration(file: Blob, timeoutMs = 4000): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const el = new Audio();
    let done = false;
    const finish = (v: number | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      el.removeAttribute('src');
      el.load();
      URL.revokeObjectURL(url);
      resolve(v);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    el.preload = 'metadata';
    el.onloadedmetadata = () => finish(Number.isFinite(el.duration) ? el.duration : null);
    el.onerror = () => finish(null);
    el.src = url;
  });
}

/**
 * Decodes the sound in this tab to draw it and play a selection. Any failure gives 'none'
 * and the page keeps working with the time fields. Big files are never decoded.
 * The context runs at 22.05 kHz to keep the decoded sound small.
 */
export async function decodeForWaveform(file: File): Promise<DecodeResult> {
  try {
    if (tooLargeForWaveform(file.size, null)) return { kind: 'large' };
    const Ctx = contextCtor();
    if (!Ctx) return { kind: 'none' };
    const seconds = await probeDuration(file);
    if (tooLargeForWaveform(file.size, seconds)) return { kind: 'large' };
    let ctx: AudioContext;
    try { ctx = new Ctx({ sampleRate: 22050 }); } catch { ctx = new Ctx(); }
    try {
      const buffer = await ctx.decodeAudioData(await file.arrayBuffer());
      if (tooLargeForWaveform(file.size, buffer.duration)) { void ctx.close(); return { kind: 'large' }; }
      const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
      return { kind: 'ok', decoded: { ctx, buffer, peaks: computePeaks(channels, PEAK_BUCKETS) } };
    } catch {
      void ctx.close();
      return { kind: 'none' };
    }
  } catch {
    return { kind: 'none' };
  }
}
