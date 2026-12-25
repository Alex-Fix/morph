import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { NOTES_CACHE } from '../../core/offline/offline';
import { knownExt } from '../../core/stats/known-ext';
import { StatsService } from '../../core/stats/stats.service';
import { ToolAbortedError, ToolError } from '../../core/tool-runner/tool-runner';
import { inputExtOf } from './audio-format';
import { MAX_NOTES_SECONDS, NOTES_RATE } from './notes-engine';
import { NotesStage, isNotesEvent } from './notes-job';
import { NOTES_MODEL_URL } from './notes-model';
import { NOTES_RUNNER } from './notes-runner';
import { DetectedNote } from './notes-segment';
import { ORT_MJS_URL, ORT_WASM_BYTES, ORT_WASM_URL } from './stt-assets';
import { selectedSeconds } from './stt-audio';
import { STT_DECODE } from './stt-tool.service';

export interface NotesRequest { file: File; start: number | null; end: number | null; /** Length of the file when it is known. */ duration: number | null }
export interface NotesOptions {
  signal: AbortSignal;
  onStage: (stage: 'reading' | NotesStage) => void;
  onBytes: (done: number, total: number) => void;
  onProgress: (fraction: number) => void;
}
/** Notes in seconds from `offset`, which is where the analysed part starts in the file. */
export interface FoundNotes { notes: DetectedNote[]; seconds: number; offset: number }

@Injectable()
export class NotesToolService {
  private readonly win = inject(DOCUMENT).defaultView!;
  private readonly decode = inject(STT_DECODE);
  private readonly runner = inject(NOTES_RUNNER);
  private readonly stats = inject(StatsService);

  readonly supported = typeof this.win.WebAssembly !== 'undefined' && typeof this.win.Worker !== 'undefined';

  /** Whether the runtime and the model are saved in this browser, so that it works offline. */
  async saved(): Promise<boolean> {
    const files = await Promise.all([ORT_MJS_URL, ORT_WASM_URL, NOTES_MODEL_URL].map((u) => this.win.caches?.match(u).then(Boolean, () => false) ?? false));
    return files.every(Boolean);
  }

  /** Statistics get the extension and the size of the file only: no name, no notes and not how many. */
  private report(file: File) {
    const inputExt = knownExt(inputExtOf(file.name), 'unknown');
    return { tool: 'audio', converter: `${inputExt}-to-notes`, inputExt, sizeBytes: file.size };
  }

  async find(r: NotesRequest, o: NotesOptions): Promise<FoundNotes> {
    const report = { ...this.report(r.file), outputExt: 'txt' };
    try {
      o.onStage('reading');
      const tooLong = () => new ToolError('The part is too long.', 'too-long');
      if (r.duration !== null && selectedSeconds(r.duration, r.start, r.end) > MAX_NOTES_SECONDS) throw tooLong();
      const samples = await this.decode(r.file, r.start, r.end, o.signal);
      if (o.signal.aborted) throw new ToolAbortedError();
      const seconds = samples.length / NOTES_RATE;
      if (seconds > MAX_NOTES_SECONDS + 1) throw tooLong();
      const { notes } = await this.runner.run(
        { samples, ortMjs: ORT_MJS_URL, ortWasm: ORT_WASM_URL, ortWasmBytes: ORT_WASM_BYTES, cacheName: NOTES_CACHE },
        { signal: o.signal, transfer: [samples.buffer], onProgress: o.onProgress, onEvent: (e) => { if (isNotesEvent(e)) { if (e.type === 'stage') o.onStage(e.stage); else o.onBytes(e.done, e.total); } } },
      );
      if (notes.length) void this.stats.record(report); // no notes: there is no list, so nothing to count
      return { notes, seconds, offset: r.start ?? 0 };
    } catch (error) {
      if (!(error instanceof ToolAbortedError)) {
        this.release(); // a failed run may have left the engine in a bad state
        void this.stats.record({ ...report, error });
      }
      throw error;
    }
  }

  /** The notes of this file were saved as MIDI or MusicXML. */
  exported(file: File, outputExt: 'mid' | 'musicxml'): void {
    void this.stats.record({ ...this.report(file), outputExt });
  }

  /** Ends the worker and gives its memory back. The next run starts it again from the saved files. */
  release(): void { this.runner.dispose?.(); }
}
