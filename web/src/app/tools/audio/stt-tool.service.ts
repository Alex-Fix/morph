import { InjectionToken, Injectable, inject } from '@angular/core';
import { SpeechModel, MODELS_URL, SPEECH_CACHE } from '../../core/speech/speech-models';
import { knownExt } from '../../core/stats/known-ext';
import { StatsService } from '../../core/stats/stats.service';
import { ToolAbortedError } from '../../core/tool-runner/tool-runner';
import { inputExtOf } from './audio-format';
import { decodeForSpeech } from './stt-decode';
import { ORT_MJS_URL, ORT_WASM_URL } from './stt-assets';
import { SttEvent, SttOutput, SttTask, isSttEvent } from './stt-protocol';
import { WHISPER_RATE } from './stt-audio';
import { allSilent, silentBlocks } from './stt-silence';
import { STT_RUNNER } from './stt-runner';

export interface TranscribeRequest {
  file: File;
  model: SpeechModel;
  language: string | null;
  task: SttTask;
  start: number | null;
  end: number | null;
}
export interface TranscribeOptions {
  signal: AbortSignal;
  onStage: (stage: 'reading' | 'loading' | 'running') => void;
  onEvent: (e: SttEvent) => void;
  onProgress: (fraction: number) => void;
}

/** Reads and prepares the sound. A token so that tests can supply sound without a browser decoder. */
export const STT_DECODE = new InjectionToken<typeof decodeForSpeech>('STT_DECODE', { factory: () => decodeForSpeech });

@Injectable()
export class SttToolService {
  private readonly decode = inject(STT_DECODE);
  private readonly runner = inject(STT_RUNNER);
  private readonly stats = inject(StatsService);

  /** Only the extension, the model id and the byte size are reported: no names, no text, no language. */
  async transcribe(r: TranscribeRequest, o: TranscribeOptions): Promise<SttOutput> {
    const inputExt = knownExt(inputExtOf(r.file.name), 'unknown');
    const report = { tool: 'audio', converter: `transcribe-${r.model.id}`, inputExt, outputExt: 'txt', sizeBytes: r.file.size };
    try {
      o.onStage('reading');
      const samples = await this.decode(r.file, r.start, r.end, o.signal);
      if (o.signal.aborted) throw new ToolAbortedError();
      const seconds = samples.length / WHISPER_RATE;
      const silent = silentBlocks(samples);
      if (allSilent(silent)) {
        // Nothing but silence: the model would only make text up, so it is not even started.
        void this.stats.record(report);
        return { text: '', chunks: [], seconds, silent };
      }
      const result = await this.runner.run(
        { samples, folder: r.model.folder, language: r.language, task: r.task, modelsPath: MODELS_URL, ortMjs: ORT_MJS_URL, ortWasm: ORT_WASM_URL, cacheName: SPEECH_CACHE },
        { signal: o.signal, onProgress: o.onProgress, transfer: [samples.buffer], onEvent: (e) => { if (isSttEvent(e)) { if (e.type === 'stage') o.onStage(e.stage); o.onEvent(e); } } },
      );
      void this.stats.record(report);
      return { ...result, seconds, silent };
    } catch (error) {
      if (!(error instanceof ToolAbortedError)) void this.stats.record({ ...report, error });
      throw error;
    } finally {
      this.release();
    }
  }

  /** Ends the worker: the loaded model and the engine's memory (several hundred MB) are given back. The next run loads them again from the saved files. */
  release(): void {
    (this.runner as { dispose?: () => void }).dispose?.();
  }
}
