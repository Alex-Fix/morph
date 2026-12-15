import { WHISPER_RATE, checkInput, downmixToMono, resample, sliceRange, SttInputError } from './stt-audio';
import { probeDuration } from './audio-decode';

type OfflineCtor = new (channels: number, length: number, sampleRate: number) => OfflineAudioContext;
const offlineCtor = (): OfflineCtor | null => {
  const w = globalThis as unknown as { OfflineAudioContext?: OfflineCtor; webkitOfflineAudioContext?: OfflineCtor };
  return w.OfflineAudioContext ?? w.webkitOfflineAudioContext ?? null;
};

/**
 * Reads the file with the browser's own decoder and returns the selected part as 16 kHz mono floats, ready for Whisper.
 * Checks the length first so a huge file is refused with a clear message instead of freezing the tab.
 * The result is a fresh copy, so it can be moved to the worker.
 */
export async function decodeForSpeech(file: File, start: number | null, end: number | null): Promise<Float32Array<ArrayBuffer>> {
  const probed = await probeDuration(file);
  // The whole file is decoded even for a selection, so the check is on the whole length.
  checkInput(file.size, probed);
  const Ctx = offlineCtor();
  if (!Ctx) throw new SttInputError('empty', 'This browser cannot read audio here. Try a current version of Chrome, Firefox or Safari.');
  let ctx: OfflineAudioContext;
  try { ctx = new Ctx(1, 1, WHISPER_RATE); } catch { ctx = new Ctx(1, 1, 44100); }
  // The browser resamples to the context rate while decoding; if it did not, resample here.
  const buffer = await ctx.decodeAudioData(await file.arrayBuffer());
  const mono = downmixToMono(Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i)));
  const samples = buffer.sampleRate === WHISPER_RATE ? mono : resample(mono, buffer.sampleRate);
  const part = sliceRange(samples, WHISPER_RATE, start, end);
  checkInput(file.size, part.length / WHISPER_RATE);
  if (part.length < WHISPER_RATE / 10) throw new SttInputError('empty', 'The selected part is empty. Choose a longer part of the sound.');
  return part.slice() as Float32Array<ArrayBuffer>;
}
