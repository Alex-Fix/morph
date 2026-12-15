import { CHUNK_SECONDS, STRIDE_SECONDS, expectedChunks } from './stt-audio';

/** Whisper timestamp tokens count in steps of 20 ms. */
export const TIMESTAMP_STEP = 0.02;
/** The most the bar shows before the result is there. */
export const MAX_RUNNING_FRACTION = 0.99;

export interface PassAdvance { empty: boolean; seconds: number }

/**
 * What one decoding pass did to the position inside its 30 s window. The library decodes a window in several passes
 * ("seek" loop): a pass that ends on a pair of timestamps moves on by the last finished segment, anything else
 * consumes the rest of the window. This mirrors that rule, so the position can be known without waiting for the result.
 * `generated` are the tokens after the prompt; `eos` is dropped from the end.
 */
export function passAdvance(generated: readonly number[], timestampBegin: number, eos: number | null, windowSeconds = CHUNK_SECONDS): PassAdvance {
  const t = generated.length && generated[generated.length - 1] === eos ? generated.slice(0, -1) : generated;
  if (t.length === 0) return { empty: true, seconds: 0 };
  const isTs = t.map((x) => x >= timestampBegin);
  const single = t.length >= 2 && isTs[t.length - 1] && !isTs[t.length - 2];
  let lastBoundary = -1;
  for (let i = 0; i < t.length - 1; i++) if (isTs[i] && isTs[i + 1]) lastBoundary = i + 1;
  if (lastBoundary < 0 || single) return { empty: false, seconds: windowSeconds };
  return { empty: false, seconds: Math.min(windowSeconds, (t[lastBoundary - 1] - timestampBegin) * TIMESTAMP_STEP) };
}

/** Follows the sound position through the windows (30 s long, a new one every 20 s). */
export class ProgressTracker {
  private window = 0;
  private seek = 0;
  readonly windows: number;

  constructor(readonly totalSeconds: number) { this.windows = expectedChunks(totalSeconds); }

  /** The real length of window k: the last one is shorter than 30 s. */
  private length(k: number): number {
    const jump = CHUNK_SECONDS - 2 * STRIDE_SECONDS;
    return Math.max(1, Math.min(CHUNK_SECONDS, this.totalSeconds - k * jump));
  }

  pass(a: PassAdvance): void {
    if (this.window >= this.windows) return;
    if (a.empty) { this.window++; this.seek = 0; return; }
    this.seek += a.seconds;
    if (this.seek >= this.length(this.window) - 0.5) { this.window++; this.seek = 0; }
  }

  /** Work done, 0 to 1. Windows count equally. */
  get fraction(): number {
    if (this.window >= this.windows) return 1;
    return Math.min(1, (this.window + Math.min(1, this.seek / this.length(this.window))) / this.windows);
  }

  /** The window being worked on, from 1. */
  get current(): number { return Math.min(this.window + 1, this.windows); }
}

/** What the bar and the text may show: never complete before the result exists. */
export const shownFraction = (fraction: number): number => Math.min(MAX_RUNNING_FRACTION, Math.max(0, fraction));

/** Seconds left, or null while it is too early to tell. 0 means "about to finish". */
export function secondsLeft(fraction: number, elapsedMs: number): number | null {
  if (fraction >= MAX_RUNNING_FRACTION) return 0;
  if (fraction < 0.03 || elapsedMs < 2000) return null;
  return Math.max(0, Math.round((elapsedMs * (1 - fraction)) / fraction / 1000));
}

/** Sound seconds processed per second of waiting. */
export const processingSpeed = (fraction: number, totalSeconds: number, elapsedMs: number): number =>
  elapsedMs > 0 && fraction > 0 ? Math.round(((fraction * totalSeconds) / (elapsedMs / 1000)) * 10) / 10 : 0;
