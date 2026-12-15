import { WHISPER_RATE } from './stt-audio';
import { Segment } from './stt-format';

/** Below this the block is treated as silence: about -56 dBFS RMS, or a peak under 0.001 (digital silence and dithering). */
export const SILENT_RMS = 0.0015;
export const SILENT_PEAK = 0.001;
export const BLOCK_SECONDS = 1;

export interface Level { rms: number; peak: number }

export function level(samples: Float32Array): Level {
  let sum = 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i];
    sum += v * v;
    const a = v < 0 ? -v : v;
    if (a > peak) peak = a;
  }
  return { rms: samples.length ? Math.sqrt(sum / samples.length) : 0, peak };
}

export const isSilentLevel = (l: Level): boolean => l.peak < SILENT_PEAK || l.rms < SILENT_RMS;

/** One flag per second of sound: true where it is silent. */
export function silentBlocks(samples: Float32Array, rate = WHISPER_RATE, block = BLOCK_SECONDS): boolean[] {
  const size = Math.max(1, Math.round(rate * block));
  const out: boolean[] = [];
  for (let i = 0; i < samples.length; i += size) out.push(isSilentLevel(level(samples.subarray(i, Math.min(samples.length, i + size)))));
  return out;
}

export const allSilent = (blocks: readonly boolean[]): boolean => blocks.every(Boolean);

/**
 * Drops pieces that lie completely inside silence: whatever the model wrote there was made up. `offset` is the start of the
 * sound in the file (the pieces' times include it); a piece that touches any sound stays.
 */
export function dropInSilence(segments: readonly Segment[], blocks: readonly boolean[], offset = 0, block = BLOCK_SECONDS): Segment[] {
  return segments.filter((s) => {
    const a = Math.max(0, Math.floor((s.start - offset) / block));
    const b = Math.min(blocks.length - 1, Math.max(a, Math.ceil((s.end - offset) / block) - 1));
    for (let i = a; i <= b; i++) if (!blocks[i]) return true;
    return a > blocks.length - 1; // outside the sound: nothing to judge by, keep
  });
}
