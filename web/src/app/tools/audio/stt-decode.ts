import { ToolAbortedError } from '../../core/tool-runner/tool-runner';
import { WHISPER_RATE, SttInputError, checkDecoded, checkInput, downmixToMono, resample, sliceRange } from './stt-audio';
import { probeDuration } from '../../shared/media/media-decode';

type OfflineCtor = new (channels: number, length: number, sampleRate: number) => OfflineAudioContext;
const offlineCtor = (): OfflineCtor | null => {
  const w = globalThis as unknown as { OfflineAudioContext?: OfflineCtor; webkitOfflineAudioContext?: OfflineCtor };
  return w.OfflineAudioContext ?? w.webkitOfflineAudioContext ?? null;
};

/** Settles with the promise, or at once with "cancelled" when the signal fires (the work itself cannot be stopped, but its result is dropped). */
export function abortable<T>(p: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return p;
  if (signal.aborted) return Promise.reject(new ToolAbortedError());
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new ToolAbortedError());
    signal.addEventListener('abort', onAbort, { once: true });
    p.then(
      (v) => { signal.removeEventListener('abort', onAbort); resolve(v); },
      (e) => { signal.removeEventListener('abort', onAbort); reject(e); },
    );
  });
}

export interface Channels { data: readonly Float32Array[]; rate: number }

/**
 * The selected part as 16 kHz mono floats in a buffer of its own. Only the selection is mixed and converted, so nothing the size
 * of the whole file is copied again; `owned` tells whether the result already is a fresh array or still a view of the decoded sound.
 */
export function prepareSelection(c: Channels, start: number | null, end: number | null): Float32Array<ArrayBuffer> {
  const parts = c.data.map((ch) => sliceRange(ch, c.rate, start, end));
  const mono = downmixToMono(parts);
  const converted = resample(mono, c.rate, WHISPER_RATE);
  const owned = parts.length > 1 || c.rate !== WHISPER_RATE;
  return (owned ? converted : converted.slice()) as Float32Array<ArrayBuffer>;
}

/** The whole file, decoded by the browser at `rate` (or, in a browser that cannot, at another one). `check` refuses what is too large to work with. */
export async function decodeAt(file: File, rate: number, signal?: AbortSignal, check = checkDecoded): Promise<AudioBuffer> {
  const Ctx = offlineCtor();
  if (!Ctx) throw new SttInputError('empty', 'This browser cannot read audio here. Try a current version of Chrome, Firefox or Safari.');
  let ctx: OfflineAudioContext;
  try { ctx = new Ctx(1, 1, rate); } catch { ctx = new Ctx(1, 1, 44100); }
  // The browser resamples to the context rate while decoding; the caller converts if it did not.
  const buffer = await abortable(file.arrayBuffer().then((data) => ctx.decodeAudioData(data)), signal);
  check(buffer.length, buffer.numberOfChannels, buffer.sampleRate);
  return buffer;
}

/**
 * Reads the file with the browser's own decoder and returns the selected part as 16 kHz mono floats, ready for Whisper.
 * Lengths are checked before and right after decoding so a huge file is refused with a clear message instead of freezing the tab.
 * Cancel returns at once; a decode that is still running is ignored.
 */
export async function decodeForSpeech(file: File, start: number | null, end: number | null, signal?: AbortSignal): Promise<Float32Array<ArrayBuffer>> {
  const probed = await abortable(probeDuration(file), signal);
  // The whole file is decoded even for a selection, so the check is on the whole length.
  checkInput(file.size, probed);
  const buffer = await decodeAt(file, WHISPER_RATE, signal);
  const out = prepareSelection({ data: Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i)), rate: buffer.sampleRate }, start, end);
  if (signal?.aborted) throw new ToolAbortedError();
  checkInput(file.size, out.length / WHISPER_RATE);
  if (out.length < WHISPER_RATE / 10) throw new SttInputError('empty', 'The selected part is empty. Choose a longer part of the sound.');
  return out;
}
