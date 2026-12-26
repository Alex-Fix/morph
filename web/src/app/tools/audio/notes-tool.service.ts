import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { NOTES_CACHE, PIANO_CACHE } from '../../core/offline/offline';
import { knownExt } from '../../core/stats/known-ext';
import { StatsService } from '../../core/stats/stats.service';
import { ToolAbortedError, ToolError } from '../../core/tool-runner/tool-runner';
import { inputExtOf } from './audio-format';
import { MAX_NOTES_SECONDS, NOTES_RATE } from './notes-engine';
import { NotesStage, isNotesEvent } from './notes-job';
import { NOTES_MODEL_URL } from './notes-model';
import { NOTES_RUNNER } from './notes-runner';
import { DetectedNote } from './notes-segment';
import { PIANO_DECODE } from './piano-decode';
import { BeatCurves } from './piano-grid';
import { threadCount } from './piano-job';
import { PIANO_URLS } from './piano-model';
import { PIANO_FONT } from './piano-pdf';
import { PedalPress, PianoNote } from './piano-notes';
import { PIANO_RUNNER } from './piano-runner';
import { PianoScore, makeScore } from './piano-score';
import { PIANO_RATE } from './piano-transkun';
import { ORT_MJS_URL, ORT_THREADS_MJS_URL, ORT_WASM_BYTES, ORT_WASM_URL } from './stt-assets';
import { selectedSeconds } from './stt-audio';
import { STT_DECODE } from './stt-tool.service';

/** One voice with the small model, or a piano with all its notes. */
export type NotesKind = 'melody' | 'piano';
export interface NotesRequest { file: File; start: number | null; end: number | null; /** Length of the file when it is known. */ duration: number | null }
export interface NotesOptions {
  signal: AbortSignal;
  onStage: (stage: 'reading' | NotesStage) => void;
  onBytes: (done: number, total: number) => void;
  onProgress: (fraction: number) => void;
}
/** Notes in seconds from `offset`, which is where the analysed part starts in the file. */
export interface FoundNotes { notes: (DetectedNote | PianoNote)[]; seconds: number; offset: number; /** Only for a piano. */ piano?: { pedals: PedalPress[]; score: PianoScore; /** What the beats were found in, to write the score with other bars. */ curves: BeatCurves } }

const RUNTIME = { ortWasm: ORT_WASM_URL, ortWasmBytes: ORT_WASM_BYTES };
const tooLong = () => new ToolError('The part is too long.', 'too-long');
function checkLength(seconds: number, signal: AbortSignal): number {
  if (signal.aborted) throw new ToolAbortedError();
  if (seconds > MAX_NOTES_SECONDS + 1) throw tooLong();
  return seconds;
}

/** An iPad says that it is a Macintosh, but no Mac has a touch screen. */
export function seemsTight(n: { deviceMemory?: number; userAgent: string; maxTouchPoints?: number }): boolean {
  return (n.deviceMemory ?? 8) < 8 || /Android|iPhone|iPad|Mobile/.test(n.userAgent) || (n.userAgent.includes('Macintosh') && (n.maxTouchPoints ?? 0) > 1);
}

@Injectable()
export class NotesToolService {
  private readonly win = inject(DOCUMENT).defaultView!;
  private readonly decode = inject(STT_DECODE);
  private readonly runner = inject(NOTES_RUNNER);
  private readonly decodePiano = inject(PIANO_DECODE);
  private readonly pianoRunner = inject(PIANO_RUNNER);
  private readonly pianoFont = inject(PIANO_FONT);
  private readonly stats = inject(StatsService);

  readonly supported = typeof this.win.WebAssembly !== 'undefined' && typeof this.win.Worker !== 'undefined';

  /** The piano model needs more memory than this device seems to have. Browsers name at most 8 GB, and some name nothing. */
  readonly tightMemory = seemsTight(this.win.navigator);

  /** Whether the runtime and the models are saved in this browser, so that it works offline. */
  async saved(kind: NotesKind = 'melody'): Promise<boolean> {
    const files = await Promise.all([ORT_WASM_URL, ...(kind === 'piano' ? [ORT_THREADS_MJS_URL, this.pianoFont.url, ...PIANO_URLS] : [ORT_MJS_URL, NOTES_MODEL_URL])].map((u) => this.win.caches?.match(u).then(Boolean, () => false) ?? false));
    return files.every(Boolean);
  }

  /** Statistics get the extension and the size of the file only: no name, no notes and not how many. */
  private report(file: File) {
    const inputExt = knownExt(inputExtOf(file.name), 'unknown');
    return { tool: 'audio', converter: `${inputExt}-to-notes`, inputExt, sizeBytes: file.size };
  }

  async find(r: NotesRequest, o: NotesOptions, kind: NotesKind = 'melody'): Promise<FoundNotes> {
    const report = { ...this.report(r.file), outputExt: 'txt' };
    try {
      o.onStage('reading');
      if (r.duration !== null && selectedSeconds(r.duration, r.start, r.end) > MAX_NOTES_SECONDS) throw tooLong();
      const found = await (kind === 'piano' ? this.findPiano(r, o) : this.findMelody(r, o));
      if (found.notes.length) void this.stats.record(report); // no notes: there is no list, so nothing to count
      return { ...found, offset: r.start ?? 0 };
    } catch (error) {
      if (!(error instanceof ToolAbortedError)) {
        this.release(); // a failed run may have left the engine in a bad state
        void this.stats.record({ ...report, error });
      }
      throw error;
    }
  }

  private runOptions(o: NotesOptions, transfer: Transferable[]) {
    return { signal: o.signal, transfer, onProgress: o.onProgress, onEvent: (e: unknown) => { if (isNotesEvent(e)) { if (e.type === 'stage') o.onStage(e.stage); else o.onBytes(e.done, e.total); } } };
  }

  private async findMelody(r: NotesRequest, o: NotesOptions): Promise<Omit<FoundNotes, 'offset'>> {
    const samples = await this.decode(r.file, r.start, r.end, o.signal);
    const seconds = checkLength(samples.length / NOTES_RATE, o.signal);
    const { notes } = await this.runner.run({ samples, ortMjs: ORT_MJS_URL, ...RUNTIME, cacheName: NOTES_CACHE }, this.runOptions(o, [samples.buffer]));
    return { notes, seconds };
  }

  private async findPiano(r: NotesRequest, o: NotesOptions): Promise<Omit<FoundNotes, 'offset'>> {
    const channels = await this.decodePiano(r.file, r.start, r.end, o.signal);
    const seconds = checkLength(channels[0].length / PIANO_RATE, o.signal);
    // For the PDF. The notes do not need it, so a failure here waits until someone asks for the PDF.
    this.pianoFont.read().catch(() => undefined);
    const threads = threadCount(this.win.crossOriginIsolated === true, this.win.navigator.hardwareConcurrency || 1);
    const { notes, pedals, curves } = await this.pianoRunner.run({ channels, ortMjs: ORT_THREADS_MJS_URL, ...RUNTIME, cacheName: PIANO_CACHE, threads }, this.runOptions(o, channels.map((c) => c.buffer)));
    this.pianoRunner.dispose?.(); // gives back more than 2 GB
    return notes.length ? { notes, seconds, piano: { pedals, curves, score: makeScore(notes, pedals, curves) } } : { notes, seconds };
  }

  /** The notes of this file were saved as MIDI, MusicXML or PDF. */
  exported(file: File, outputExt: 'mid' | 'musicxml' | 'pdf'): void {
    void this.stats.record({ ...this.report(file), outputExt });
  }

  /** Ends the workers and gives their memory back. The next run starts them again from the saved files. */
  release(): void { this.runner.dispose?.(); this.pianoRunner.dispose?.(); }
}
