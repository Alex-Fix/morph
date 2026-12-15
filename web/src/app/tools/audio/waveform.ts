/** Pure helpers for the waveform trim control. No DOM, no Angular. */

export const MAX_WAVEFORM_BYTES = 150 * 1024 * 1024;
export const MAX_WAVEFORM_SECONDS = 2 * 3600;
export const PEAK_BUCKETS = 800;

export interface Peaks { min: Float32Array; max: Float32Array }
export type Handle = 'start' | 'end';

/** True when the file is too big to decode in memory for a picture of its sound. */
export function tooLargeForWaveform(sizeBytes: number, durationSeconds: number | null): boolean {
  return sizeBytes > MAX_WAVEFORM_BYTES || (durationSeconds !== null && durationSeconds > MAX_WAVEFORM_SECONDS);
}

/** Lowest and highest sample of every bucket, over all channels. */
export function computePeaks(channels: readonly ArrayLike<number>[], buckets = PEAK_BUCKETS): Peaks {
  const n = Math.max(1, Math.floor(buckets));
  const min = new Float32Array(n);
  const max = new Float32Array(n);
  const length = channels.reduce((m, c) => Math.max(m, c.length), 0);
  if (length === 0) return { min, max };
  for (let b = 0; b < n; b++) {
    const from = Math.floor((b * length) / n);
    const to = Math.max(from + 1, Math.floor(((b + 1) * length) / n));
    let lo = 0;
    let hi = 0;
    for (const ch of channels) {
      const end = Math.min(to, ch.length);
      for (let i = from; i < end; i++) {
        const v = ch[i];
        if (v < lo) lo = v;
        else if (v > hi) hi = v;
      }
    }
    min[b] = lo;
    max[b] = hi;
  }
  return { min, max };
}

/** How much to scale the picture so quiet files are still visible (capped). */
export function displayGain(p: Peaks): number {
  let peak = 0;
  for (let i = 0; i < p.max.length; i++) peak = Math.max(peak, p.max[i], -p.min[i]);
  return peak > 0 ? Math.min(8, 1 / peak) : 1;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export const timeToX = (t: number, duration: number, width: number): number => (duration > 0 ? clamp(t / duration, 0, 1) * width : 0);
export const xToTime = (x: number, width: number, duration: number): number => (width > 0 ? clamp(x / width, 0, 1) * duration : 0);

/** Smallest allowed distance between the handles: 0.2 s, but at least about 24 px. */
export const minGap = (duration: number, width: number): number => Math.min(duration / 2, Math.max(0.2, width > 0 ? (duration * 24) / width : 0.2));

export const roundTenth = (t: number): number => Math.round(t * 10) / 10;

export const clampStart = (t: number, end: number, gap: number): number => clamp(t, 0, Math.max(0, end - gap));
export const clampEnd = (t: number, start: number, duration: number, gap: number): number => clamp(t, Math.min(duration, start + gap), duration);

export function nearestHandle(t: number, start: number, end: number): Handle {
  return Math.abs(t - start) <= Math.abs(t - end) ? 'start' : 'end';
}

/** New time for a handle after a key press, or null when the key is not for sliders. */
export function keyTime(key: string, shift: boolean, current: number, min: number, max: number): number | null {
  const step = shift ? 10 : 1;
  switch (key) {
    case 'ArrowLeft': case 'ArrowDown': return clamp(current - step, min, max);
    case 'ArrowRight': case 'ArrowUp': return clamp(current + step, min, max);
    case 'PageDown': return clamp(current - 10, min, max);
    case 'PageUp': return clamp(current + 10, min, max);
    case 'Home': return min;
    case 'End': return max;
    default: return null;
  }
}

/** 0:12, 1:02:03 and, when there is a fraction, 0:12.5. Rounded to tenths. */
export function formatClock(seconds: number): string {
  const tenths = Math.max(0, Math.round((Number.isFinite(seconds) ? seconds : 0) * 10));
  const whole = Math.floor(tenths / 10);
  const frac = tenths % 10;
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = whole % 60;
  const ss = String(s).padStart(2, '0');
  const body = h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
  return frac ? `${body}.${frac}` : body;
}
