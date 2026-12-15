/** Pure helpers that turn decoded sound into what Whisper reads: 16 kHz mono floats, in a selected range. */
export const WHISPER_RATE = 16000;
export const CHUNK_SECONDS = 30;
export const STRIDE_SECONDS = 5;
/** Longest sound that is accepted (after cutting to the selection). */
export const MAX_SECONDS = 2 * 3600;
/** The sound is decoded in this tab before it is handed to the worker; this is the most memory that may take. */
export const MAX_DECODED_BYTES = 1024 * 1024 * 1024;
/** Files are read whole into memory before decoding, so they are capped much lower than the decoded sound. */
export const MAX_FILE_BYTES = 300 * 1024 * 1024;
/** When the browser cannot tell the length, only smaller files are tried. */
export const MAX_UNKNOWN_LENGTH_BYTES = 100 * 1024 * 1024;

export class SttInputError extends Error {
  constructor(readonly kind: 'too-long' | 'too-large' | 'empty', message: string) { super(message); this.name = 'SttInputError'; }
}

/** Averages all channels into one. Missing samples in a shorter channel count as silence. */
export function downmixToMono(channels: readonly Float32Array[]): Float32Array {
  if (channels.length === 0) return new Float32Array(0);
  if (channels.length === 1) return channels[0];
  const n = Math.max(...channels.map((c) => c.length));
  const out = new Float32Array(n);
  for (const c of channels) for (let i = 0; i < c.length; i++) out[i] += c[i];
  const k = 1 / channels.length;
  for (let i = 0; i < n; i++) out[i] *= k;
  return out;
}

/**
 * Converts the sample rate. Going down averages every input sample that falls into an output sample (a box filter, enough to avoid
 * harsh aliasing for speech); going up interpolates linearly.
 */
export function resample(input: Float32Array, from: number, to: number = WHISPER_RATE): Float32Array {
  if (!(from > 0) || !(to > 0)) throw new RangeError('The sample rate must be positive.');
  if (from === to || input.length === 0) return input;
  const outLen = Math.max(1, Math.round((input.length * to) / from));
  const out = new Float32Array(outLen);
  const ratio = from / to;
  if (ratio > 1) {
    for (let i = 0; i < outLen; i++) {
      const a = i * ratio;
      const b = Math.min(input.length, (i + 1) * ratio);
      const i0 = Math.floor(a);
      let sum = 0;
      let weight = 0;
      for (let j = i0; j < Math.ceil(b); j++) {
        const w = Math.min(j + 1, b) - Math.max(j, a);
        if (w <= 0) continue;
        sum += input[j] * w;
        weight += w;
      }
      out[i] = weight > 0 ? sum / weight : 0;
    }
  } else {
    for (let i = 0; i < outLen; i++) {
      const p = i * ratio;
      const j = Math.floor(p);
      const f = p - j;
      const a = input[Math.min(j, input.length - 1)];
      const b = input[Math.min(j + 1, input.length - 1)];
      out[i] = a + (b - a) * f;
    }
  }
  return out;
}

/** The part of the sound between two times in seconds (null: the start or end of the file). A view, not a copy. */
export function sliceRange(samples: Float32Array, rate: number, start: number | null, end: number | null): Float32Array {
  const a = Math.max(0, Math.round((start ?? 0) * rate));
  const b = Math.min(samples.length, end === null ? samples.length : Math.round(end * rate));
  return b > a ? samples.subarray(a, b) : samples.subarray(0, 0);
}

/** The seconds that will be transcribed, from the file length and the selection. */
export function selectedSeconds(duration: number, start: number | null, end: number | null): number {
  const a = Math.min(Math.max(0, start ?? 0), duration);
  const b = Math.min(Math.max(0, end ?? duration), duration);
  return Math.max(0, b - a);
}

/** Bytes needed to hold decoded sound in this tab. */
export const decodedBytes = (seconds: number, channels: number, rate: number): number => Math.ceil(seconds * rate) * 4 * channels;

/** Refuses what would take hours or exhaust memory, before any work is done. */
export function checkInput(fileBytes: number, durationSeconds: number | null): void {
  if (fileBytes <= 0) throw new SttInputError('empty', 'This file is empty.');
  if (fileBytes > MAX_FILE_BYTES) throw new SttInputError('too-large', 'This file is too large to transcribe in the browser. Cut it into parts shorter than 2 hours first.');
  if (durationSeconds === null && fileBytes > MAX_UNKNOWN_LENGTH_BYTES) throw new SttInputError('too-large', 'This file is too large to transcribe in the browser. Cut it into parts shorter than 2 hours first.');
  // Decoded sound is held at 16 kHz in up to two channels while it is converted.
  if (durationSeconds !== null && (durationSeconds > MAX_SECONDS || decodedBytes(durationSeconds, 2, WHISPER_RATE) > MAX_DECODED_BYTES))
    throw new SttInputError('too-long', 'This sound is longer than 2 hours. Select a shorter part (or cut the file) and try again.');
}

/** How many 30 second windows (5 seconds of overlap on each side) the library will run for this length. */
export function expectedChunks(seconds: number, chunk = CHUNK_SECONDS, stride = STRIDE_SECONDS): number {
  if (seconds <= chunk) return 1;
  return Math.ceil((seconds - chunk) / (chunk - 2 * stride)) + 1;
}

/** Seconds left, from the windows done so far. Null until one is done. */
export function estimateRemaining(done: number, total: number, elapsedMs: number): number | null {
  if (done <= 0 || total <= done || elapsedMs <= 0) return done > 0 && total <= done ? 0 : null;
  return Math.round(((elapsedMs / done) * (total - done)) / 1000);
}

/** "0:42", "3 min 10 s", "1 h 05 min": a short rounded duration for status lines. */
export function formatSpan(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
  return `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')} min`;
}

/** How many times faster than real time the work runs, from sound seconds done and the time spent. */
export const speedFactor = (soundSeconds: number, elapsedMs: number): number => (elapsedMs > 0 ? soundSeconds / (elapsedMs / 1000) : 0);

/** Checks a decoded buffer (its length in frames, channels and rate) before it is mixed down, so a huge one is refused early. */
export function checkDecoded(frames: number, channels: number, rate: number): void {
  const seconds = frames / rate;
  if (seconds > MAX_SECONDS || frames * channels * 4 > MAX_DECODED_BYTES)
    throw new SttInputError('too-long', 'This sound is longer than 2 hours. Select a shorter part (or cut the file) and try again.');
}
