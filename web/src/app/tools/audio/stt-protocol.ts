import { RawChunk } from './stt-format';

export type SttTask = 'transcribe' | 'translate';

/** What the page hands to the speech worker. The sound is 16 kHz mono and is moved, not copied. */
export interface SttJob {
  samples: Float32Array<ArrayBuffer>;
  /** Folder name of the model under modelsPath, for example "whisper-tiny". */
  folder: string;
  /** A language code, or null to detect it. */
  language: string | null;
  task: SttTask;
  /** Site-relative addresses (all on this site): the models folder, the WebAssembly runtime and the name of the browser cache that holds the models. */
  modelsPath: string;
  ortMjs: string;
  ortWasm: string;
  cacheName: string;
}

export interface SttResult { text: string; chunks: RawChunk[] }

/** Messages the worker sends while it works, besides the 0..1 progress. Never contain file names. */
export type SttEvent =
  | { type: 'stage'; stage: 'loading' | 'running'; total: number }
  | { type: 'language'; code: string }
  | { type: 'partial'; chunk: number; text: string }
  | { type: 'chunk'; done: number; total: number; elapsedMs: number };

export const isSttEvent = (e: unknown): e is SttEvent => typeof e === 'object' && e !== null && 'type' in e && ['stage', 'language', 'partial', 'chunk'].includes((e as { type: string }).type);
