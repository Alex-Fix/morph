import { InjectionToken } from '@angular/core';
import { ToolAbortedError } from '../../core/tool-runner/tool-runner';
import { probeDuration } from '../../shared/media/media-decode';
import { PIANO_RATE } from './piano-transkun';
import { MAX_DECODED_BYTES, SttInputError, checkInput, decodedBytes, downmixToMono, resample, sliceRange } from './stt-audio';
import { abortable, decodeAt } from './stt-decode';

export type PianoDecode = (file: File, start: number | null, end: number | null, signal?: AbortSignal) => Promise<Float32Array<ArrayBuffer>[]>;

const tooLong = () => new SttInputError('too-long', 'This file is too long to open here. Cut it into parts shorter than 40 minutes first.');

/** The same limits as for speech, but with the length that fits here. An empty file keeps its own message. */
function checkFile(bytes: number, length: number | null): void {
  if (length !== null && decodedBytes(length, 2, PIANO_RATE) > MAX_DECODED_BYTES) throw tooLong();
  try { checkInput(bytes, length); } catch (e) { throw e instanceof SttInputError && e.kind !== 'empty' ? tooLong() : e; }
}
function checkSound(frames: number, channels: number): void {
  if (frames * channels * 4 <= MAX_DECODED_BYTES) return;
  throw channels > 2 ? new SttInputError('too-long', 'This recording has too many channels to open here. Save it in stereo, or cut it into shorter parts first.') : tooLong();
}

/** The selected part at 44.1 kHz in one or two channels of its own; more channels than two are mixed into one. The browser decodes the whole file for it, so long files are refused first. */
export const decodeForPiano = async (file: File, start: number | null, end: number | null, signal?: AbortSignal, probe: (file: File) => Promise<number | null> = probeDuration): ReturnType<PianoDecode> => {
  const length = await abortable(probe(file), signal);
  checkFile(file.size, length);
  const buffer = await decodeAt(file, PIANO_RATE, signal, checkSound);
  const parts = Array.from({ length: buffer.numberOfChannels }, (_, i) => sliceRange(buffer.getChannelData(i), buffer.sampleRate, start, end));
  const channels = (parts.length > 2 ? [downmixToMono(parts)] : parts).map((part) =>
    (buffer.sampleRate === PIANO_RATE ? part.slice() : resample(part, buffer.sampleRate, PIANO_RATE)) as Float32Array<ArrayBuffer>);
  if (signal?.aborted) throw new ToolAbortedError();
  if (channels[0].length < PIANO_RATE / 10) throw new SttInputError('empty', 'The selected part is empty. Choose a longer part of the sound.');
  return channels;
};
export const PIANO_DECODE = new InjectionToken<PianoDecode>('PIANO_DECODE', { factory: () => decodeForPiano });
