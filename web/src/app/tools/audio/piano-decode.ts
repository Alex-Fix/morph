import { InjectionToken } from '@angular/core';
import { ToolAbortedError } from '../../core/tool-runner/tool-runner';
import { probeDuration } from '../../shared/media/media-decode';
import { PIANO_RATE } from './piano-transkun';
import { MAX_DECODED_BYTES, SttInputError, checkInput, decodedBytes, resample, sliceRange } from './stt-audio';
import { abortable, decodeAt } from './stt-decode';

export type PianoDecode = (file: File, start: number | null, end: number | null, signal?: AbortSignal) => Promise<Float32Array<ArrayBuffer>[]>;

const tooLong = () => new SttInputError('too-long', 'This file is too long to open here. Cut it into parts shorter than 40 minutes first.');

/** The selected part at 44.1 kHz in one or two channels of its own. The browser decodes the whole file for it, so long files are refused first. */
export const decodeForPiano: PianoDecode = async (file, start, end, signal) => {
  const length = await abortable(probeDuration(file), signal);
  if (length !== null && decodedBytes(length, 2, PIANO_RATE) > MAX_DECODED_BYTES) throw tooLong();
  checkInput(file.size, length);
  const buffer = await decodeAt(file, PIANO_RATE, signal);
  const channels = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, i) => {
    const part = sliceRange(buffer.getChannelData(i), buffer.sampleRate, start, end);
    return (buffer.sampleRate === PIANO_RATE ? part.slice() : resample(part, buffer.sampleRate, PIANO_RATE)) as Float32Array<ArrayBuffer>;
  });
  if (signal?.aborted) throw new ToolAbortedError();
  if (channels[0].length < PIANO_RATE / 10) throw new SttInputError('empty', 'The selected part is empty. Choose a longer part of the sound.');
  return channels;
};
export const PIANO_DECODE = new InjectionToken<PianoDecode>('PIANO_DECODE', { factory: () => decodeForPiano });
