import { DOCUMENT } from '@angular/common';
import { Injectable, InjectionToken, computed, inject, signal } from '@angular/core';
import { SAMPLES_CACHE } from '../../core/offline/offline';
import { getModelFile } from './notes-model';
import { DecodeSample, SampledPiano } from './notes-piano';
import { Loop, NotesPlayer, tone } from './notes-player';
import { SoundNote } from './notes-sound';
import { SAMPLES_FILE, readPack } from './piano-samples';

/** The recordings are at this rate. Decoding them at it takes less memory than at the 48 kHz of most devices, and the browser changes it while it plays. */
const DECODE_RATE = 32000;

/** Where the piano sound comes from: this browser, or else our own site. */
export interface PianoSource {
  saved(): Promise<boolean>;
  /** Rejects when `signal` is aborted, and for every failure. */
  load(onBytes: (done: number) => void, signal: AbortSignal): Promise<SampledPiano>;
}
export const PIANO_SOURCE = new InjectionToken<PianoSource>('PIANO_SOURCE', {
  factory: () => {
    const win = inject(DOCUMENT).defaultView!;
    const decode: DecodeSample = (mp3) => new OfflineAudioContext(2, 1, DECODE_RATE).decodeAudioData(mp3);
    return {
      saved: () => win.caches?.match(SAMPLES_FILE.url).then(Boolean, () => false) ?? Promise.resolve(false),
      load: async (onBytes, signal) => {
        // Its own end too: a download that stands still is given up, and must not go on unseen.
        const end = new AbortController();
        try {
          const bytes = await getModelFile(SAMPLES_FILE, SAMPLES_CACHE, [SAMPLES_FILE.url], onBytes, win.caches, (url) => fetch(url, { credentials: 'omit', signal: AbortSignal.any([signal, end.signal]) }));
          signal.throwIfAborted();
          return new SampledPiano(readPack(bytes), decode);
        } catch (e) {
          end.abort();
          throw e;
        }
      },
    };
  },
});
export const NOTES_PLAYER = new InjectionToken<(onPosition: (s: number | null) => void) => NotesPlayer>('NOTES_PLAYER', { factory: () => (onPosition) => new NotesPlayer(onPosition) });

/** What to play: the notes with their sound, how fast, and what part of them again and again. */
export interface Plan { notes: readonly SoundNote[]; rate: number; loop?: Loop | null }

/** absent: not asked for yet; off: the person stopped the download, or saves data, so only they start it. */
export type SoundState = 'absent' | 'off' | 'loading' | 'ready' | 'failed';

/** The tone plays many keys at once more softly than one voice; the recordings have their own loudness. */
const TONE_LEVEL = { one: 0.24, many: 0.08 };
/** With the limiter of the player, which adds about 4 dB to everything, ten keys at full strength just stay below what can be played. */
const PIANO_LEVEL = 0.56;

/** Plays the notes on the sampled piano, and on a plain tone until its sound is there. */
@Injectable()
export class NotesPlayback {
  private readonly win = inject(DOCUMENT).defaultView!;
  private readonly source = inject(PIANO_SOURCE);
  private readonly player = inject(NOTES_PLAYER)((s) => { this.running.set(s !== null); this.position.set(s); });
  private piano: SampledPiano | null = null;
  private plan: Plan | null = null;
  private abort?: AbortController;
  /** A play or stop makes everything that an earlier one still waits for useless. */
  private turn = 0;

  /** Seconds in the notes, while they play and while they are paused; null at the start and after the end. */
  readonly position = signal<number | null>(null);
  private readonly starting = signal(false);
  private readonly running = signal(false);
  readonly playing = computed(() => this.starting() || this.running());
  readonly sound = signal<SoundState>('absent');
  readonly bytes = signal(0);
  /** The first play will download the sound. False until that is known. */
  readonly needsDownload = signal(false);

  async check(): Promise<void> {
    this.needsDownload.set(this.sound() === 'absent' && !(await this.source.saved()));
  }

  /** From a click. It goes on from the place that is marked, or else starts with the first note. */
  async play(plan: Plan, from = this.position() ?? undefined): Promise<void> {
    const turn = ++this.turn;
    this.plan = plan;
    this.player.stop();
    this.position.set(from ?? null); // marked already while the sound is still on its way
    if (!plan.notes.length) return;
    this.player.wake();
    this.starting.set(true);
    try {
      if (this.sound() === 'absent' || this.sound() === 'failed') {
        const saved = await this.source.saved();
        if (turn !== this.turn) return;
        if (saved) await this.load();
        else if (this.savesData()) { this.needsDownload.set(false); this.sound.set('off'); }
        else void this.load();
        if (turn !== this.turn) return;
      }
      await this.begin(turn, from);
    } finally {
      if (turn === this.turn) this.starting.set(false);
    }
  }

  /** The settings changed: goes on from the same place with the new ones. */
  change(plan: Plan): void {
    const at = this.player.now();
    if (this.plan === plan || !this.playing()) return;
    this.plan = plan;
    if (at === null) return; // about to start, with the plan of that moment
    void this.begin(++this.turn, at);
  }

  /** Silent, with the place kept. */
  pause(): void {
    const at = this.player.now() ?? this.position();
    this.stop();
    this.position.set(at);
  }

  /** Another place: goes on from there when it plays, and only marks it when it does not. */
  seek(plan: Plan, to: number): void {
    if (this.playing()) void this.play(plan, to);
    else this.position.set(to);
  }

  /** Silent, and back at the start. */
  stop(): void {
    this.turn++;
    this.starting.set(false);
    this.player.stop();
    this.position.set(null);
  }

  /** Gets the piano sound. While a plain tone plays, the piano takes over. */
  async load(): Promise<void> {
    if (this.sound() === 'loading' || this.sound() === 'ready') return;
    const ctrl = (this.abort = new AbortController());
    this.bytes.set(0);
    this.needsDownload.set(false);
    this.sound.set('loading');
    try {
      const piano = await this.source.load((n) => this.bytes.set(n), ctrl.signal);
      if (ctrl.signal.aborted) return;
      this.piano = piano;
      this.sound.set('ready');
      const at = this.player.now();
      if (at !== null) await this.begin(++this.turn, at);
    } catch {
      if (!ctrl.signal.aborted) this.sound.set('failed');
    }
  }

  cancelLoad(): void {
    if (this.sound() !== 'loading') return;
    this.abort?.abort();
    this.sound.set('off');
  }

  dispose(): void {
    this.turn++;
    this.abort?.abort();
    this.player.dispose();
    this.piano = null;
  }

  private async begin(turn: number, from?: number): Promise<void> {
    const plan = this.plan!;
    const sounding = this.player.now() !== null;
    const many = plan.notes.some((n, i) => (plan.notes[i + 1]?.start ?? Infinity) < n.end - 0.05);
    let piano = this.piano;
    try {
      await piano?.prepare(plan.notes);
    } catch {
      // This browser cannot decode the recordings, or has no memory for them.
      this.piano = piano = null;
      this.sound.set('failed');
    }
    if (turn !== this.turn) return;
    const now = this.player.now();
    if (sounding && now === null) return; // it ended meanwhile
    if (plan !== this.plan) return this.begin(turn, from);
    // The old sound went on while the recordings were decoded.
    const at = now ?? from;
    const how = { from: at, rate: plan.rate, loop: plan.loop };
    this.player.play(plan.notes, piano ? { voice: piano.voice, level: PIANO_LEVEL, ...how } : { voice: tone, level: many ? TONE_LEVEL.many : TONE_LEVEL.one, ...how });
  }

  private savesData(): boolean {
    return (this.win.navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
  }
}
