import { DetectedNote } from './notes-segment';

/** How far ahead tones are planned, and how often. A tab in the background runs timers about once a second, so ahead is longer than that. */
const AHEAD = 2.5;
const EVERY_MS = 400;
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** Plays notes with a plain synthesised tone. `onPosition` gets the seconds while it plays and null when it ends. */
export class NotesPlayer {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private timer?: ReturnType<typeof setInterval>;
  private frame = 0;

  constructor(private readonly onPosition: (seconds: number | null) => void, private readonly makeContext: () => AudioContext = () => new AudioContext()) {}

  /** `level` is the loudness of one tone: chords need less. */
  play(notes: readonly (DetectedNote & { velocity?: number })[], level = 0.35): void {
    this.stop();
    if (!notes.length) return;
    const ctx = (this.ctx ??= this.makeContext());
    void ctx.resume();
    const out = (this.out = ctx.createGain());
    out.gain.value = level;
    out.connect(ctx.destination);
    // The silence before the first note is skipped.
    const first = Math.max(0, notes[0].start - 0.1);
    const zero = ctx.currentTime + 0.1 - first;
    const end = notes.reduce((t, n) => Math.max(t, n.end), 0);
    let next = 0;
    const plan = () => {
      for (; next < notes.length && zero + notes[next].start < ctx.currentTime + AHEAD; next++) this.tone(ctx, out, notes[next], zero);
      if (ctx.currentTime - zero > end + 0.2) this.stop();
    };
    plan();
    this.timer = setInterval(plan, EVERY_MS);
    const tick = () => {
      if (this.out !== out) return;
      this.onPosition(Math.min(end, Math.max(first, ctx.currentTime - zero)));
      this.frame = requestAnimationFrame(tick);
    };
    tick();
  }

  private tone(ctx: AudioContext, out: GainNode, n: DetectedNote & { velocity?: number }, zero: number): void {
    const from = Math.max(ctx.currentTime, zero + n.start);
    const to = Math.max(from + 0.05, zero + n.end);
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    const loud = n.velocity === undefined ? 1 : 0.2 + (0.8 * n.velocity) / 127;
    osc.type = 'triangle';
    osc.frequency.value = hz(n.midi);
    env.gain.setValueAtTime(0, from);
    env.gain.linearRampToValueAtTime(loud, from + 0.01);
    env.gain.setValueAtTime(loud, to - 0.03);
    env.gain.linearRampToValueAtTime(0, to);
    osc.connect(env).connect(out);
    osc.start(from);
    osc.stop(to);
  }

  stop(): void {
    clearInterval(this.timer);
    cancelAnimationFrame(this.frame);
    if (!this.out) return;
    this.out.disconnect(); // the planned tones run out unheard
    this.out = null;
    this.onPosition(null);
  }

  dispose(): void {
    this.stop();
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
  }
}
