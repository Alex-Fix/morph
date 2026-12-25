import { SoundNote } from './notes-sound';

/** How far ahead notes are planned, and how often. A tab in the background runs timers about once a second, so ahead is longer than that. */
const AHEAD = 2.5;
const EVERY_MS = 400;
/** What still rings after the last note stops. */
const TAIL = 0.4;

/** When one note is heard, in seconds of the audio context. `into` is how much of it is over already. */
export interface VoiceTimes { from: number; to: number; into: number }
/** Plans one note. Everything it makes must end by itself. */
export type Voice = (ctx: BaseAudioContext, out: AudioNode, note: SoundNote, at: VoiceTimes) => void;
export interface PlayOptions {
  voice: Voice;
  /** The loudness of the whole. */
  level: number;
  /** Seconds in the notes; without it the silence before the first note is skipped. */
  from?: number;
  /** 2 is twice as fast. The pitch stays. */
  rate?: number;
}

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
/** A plain synthesised tone, for when the piano sound is not there. */
export const tone: Voice = (ctx, out, n, { from, to: end }) => {
  const to = Math.max(from + 0.05, end);
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  const loud = 0.2 + (0.8 * n.velocity) / 127;
  osc.type = 'triangle';
  osc.frequency.value = hz(n.midi);
  env.gain.setValueAtTime(0, from);
  env.gain.linearRampToValueAtTime(loud, from + 0.01);
  env.gain.setValueAtTime(loud, to - 0.03);
  env.gain.linearRampToValueAtTime(0, to);
  osc.connect(env).connect(out);
  osc.start(from);
  osc.stop(to);
};

/** Plays notes. `onPosition` gets the seconds in the notes while it plays and null when it ends. */
export class NotesPlayer {
  private ctx: AudioContext | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private out: GainNode | null = null;
  private timer?: ReturnType<typeof setInterval>;
  private frame = 0;

  constructor(private readonly onPosition: (seconds: number | null) => void, private readonly makeContext: () => AudioContext = () => new AudioContext()) {}

  /** Browsers let sound start only from a click or a key, so this is called there, also when the first note comes later. */
  wake(): AudioContext {
    if (!this.ctx) {
      this.ctx = this.makeContext();
      // Many keys at once add up to more than the loudest that can be played.
      this.limiter = this.ctx.createDynamicsCompressor();
      this.limiter.threshold.value = -6;
      this.limiter.ratio.value = 12;
      this.limiter.connect(this.ctx.destination);
    }
    void this.ctx.resume();
    return this.ctx;
  }

  /** `notes` are in the order they start. */
  play(notes: readonly SoundNote[], { voice, level, from, rate = 1 }: PlayOptions): void {
    this.stop();
    if (!notes.length) return;
    const ctx = this.wake();
    const out = (this.out = ctx.createGain());
    out.gain.value = level;
    out.connect(this.limiter!);
    const first = Math.max(0, from ?? notes[0].start - 0.1);
    const zero = ctx.currentTime + 0.1 - first / rate;
    const end = notes.reduce((t, n) => Math.max(t, n.end), 0);
    const plan = (n: SoundNote) => {
      const nominal = zero + n.start / rate;
      const at = Math.max(ctx.currentTime, first > n.start ? zero + first / rate : 0, nominal);
      const to = zero + n.end / rate;
      if (to > at + 0.03) voice(ctx, out, n, { from: at, to, into: at - nominal });
    };
    // Keys that are still down, or held by the pedal, when it starts in the middle.
    let next = notes.findIndex((n) => n.start >= first - 1e-6);
    if (next < 0) next = notes.length;
    for (let i = 0; i < next; i++) plan(notes[i]);
    const ahead = () => {
      for (; next < notes.length && zero + notes[next].start / rate < ctx.currentTime + AHEAD; next++) plan(notes[next]);
      if ((ctx.currentTime - zero) * rate > end + TAIL * rate) this.stop();
    };
    ahead();
    this.timer = setInterval(ahead, EVERY_MS);
    const tick = () => {
      if (this.out !== out) return;
      this.onPosition(Math.min(end, Math.max(first, (ctx.currentTime - zero) * rate)));
      this.frame = requestAnimationFrame(tick);
    };
    tick();
  }

  stop(): void {
    clearInterval(this.timer);
    cancelAnimationFrame(this.frame);
    if (!this.out) return;
    this.out.disconnect(); // the planned notes run out unheard
    this.out = null;
    this.onPosition(null);
  }

  dispose(): void {
    this.stop();
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
    this.limiter = null;
  }
}
