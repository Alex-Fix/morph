import { Voice } from './notes-player';
import { SoundNote } from './notes-sound';
import { Choice, SamplePack, choose } from './piano-samples';

/** A decoded recording and where its attack starts: some decoders put silence in front of an MP3. */
export interface Sample { buffer: AudioBuffer; attack: number }
export type DecodeSample = (mp3: ArrayBuffer) => Promise<AudioBuffer>;

/** How fast a damper stops a string (time constant), and how long that is followed. */
const DAMP = 0.07;
const DAMPED = 0.5;
/** The strings from F6 up have no damper: they ring until they are silent. */
const NO_DAMPER = 89;
/** The recordings start this long before the attack (deploy/make-piano-samples.py). */
const BEFORE = 0.004;
/** Files that are decoded at the same time. */
const AT_ONCE = 8;

/** Where the sound starts, at most a tenth of a second into the file. */
export function attackOf(buffer: Pick<AudioBuffer, 'sampleRate' | 'length' | 'getChannelData'>): number {
  const x = buffer.getChannelData(0).subarray(0, Math.round(buffer.sampleRate / 10));
  const loud = 0.02 * x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  return Math.max(0, x.findIndex((v) => Math.abs(v) > loud) / buffer.sampleRate - BEFORE);
}

/** A piano made of recordings. Only the recordings that a piece needs are decoded: all of them would take 180 MB. */
export class SampledPiano {
  private readonly samples = new Map<number, Sample>();
  private readonly key = (c: Pick<Choice, 'note' | 'layer'>) => c.note * 8 + c.layer;

  constructor(private readonly pack: SamplePack, private readonly decode: DecodeSample) {}

  /** Must be done before the notes are played. */
  async prepare(notes: readonly SoundNote[]): Promise<void> {
    const wanted = new Map<number, Choice>();
    for (const n of notes) { const c = choose(this.pack, n.midi, n.velocity); if (!this.samples.has(this.key(c))) wanted.set(this.key(c), c); }
    const list = [...wanted.values()];
    for (let i = 0; i < list.length; i += AT_ONCE) await Promise.all(list.slice(i, i + AT_ONCE).map(async (c) => {
      // The decoder takes the memory that it gets, so it gets a copy.
      const buffer = await this.decode(this.pack.notes[c.note].files[c.layer].slice().buffer);
      this.samples.set(this.key(c), { buffer, attack: attackOf(buffer) });
    }));
  }

  readonly voice: Voice = (ctx, out, n, { from, to, into }) => {
    const c = choose(this.pack, n.midi, n.velocity);
    const sample = this.samples.get(this.key(c));
    if (!sample) return from;
    const offset = sample.attack + into * c.speed;
    if (offset >= sample.buffer.duration) return from; // it has died away by now
    const source = ctx.createBufferSource();
    const env = ctx.createGain();
    source.buffer = sample.buffer;
    source.playbackRate.value = c.speed;
    if (into > 0.005) { env.gain.setValueAtTime(0, from); env.gain.linearRampToValueAtTime(c.gain, from + 0.015); } // in the middle of the sound: no click
    else env.gain.setValueAtTime(c.gain, from);
    source.connect(env).connect(out);
    source.start(from, offset);
    const over = from + (sample.buffer.duration - offset) / c.speed;
    if (n.midi >= NO_DAMPER) return over; // the recording ends by itself
    const end = Math.max(from + 0.05, to);
    env.gain.setTargetAtTime(0, end, DAMP);
    source.stop(end + DAMPED);
    return Math.min(over, end + DAMPED);
  };
}
