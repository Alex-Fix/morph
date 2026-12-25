import { ToolError } from '../../core/tool-runner/tool-runner';
import { SttInputError } from './stt-audio';

export type SttErrorKind = 'not-installed' | 'oom' | 'engine' | 'unsupported' | 'decode' | 'failed';

/** Decides what went wrong from what the speech library threw. Used inside the worker, so it only looks at the error. */
export function classifyWorkerError(e: unknown): SttErrorKind {
  const text = `${e instanceof Error ? e.name : ''} ${e instanceof Error ? e.message : String(e)}`.toLowerCase();
  if (/not found locally|modelfilenotfound|\b404\b|could not locate file|unable to load from local path|allowremotemodels/.test(text)) return 'not-installed';
  if (/out of memory|allocation failed|array buffer allocation|invalid typed array length|memory access out of bounds|rangeerror|\boom\b|bad_alloc|\bmemory\b/.test(text)) return 'oom';
  if (/webassembly|wasm|dynamically imported module|failed to fetch|importscripts|backend/.test(text)) return 'engine';
  return 'failed';
}

const TEXT: Record<SttErrorKind, string> = {
  'not-installed': 'The speech model is not installed on this server.',
  oom: 'The speech engine ran out of memory. Try the Fast model or select a shorter part of the file.',
  engine: 'The speech engine could not start in this browser. If you are offline, it must be saved first (see Offline use).',
  unsupported: 'This browser cannot run speech to text. It needs WebAssembly and the Cache API.',
  decode: 'This sound could not be read by the browser. Try another file or convert it to MP3 or WAV first.',
  failed: 'Transcribing did not work. Nothing was uploaded. Try again, or choose the other model.',
};

/** A message that is safe to show, for any error that reaches the page. */
export function sttErrorText(e: unknown): string {
  if (e instanceof SttInputError) return e.message;
  if (['EncodingError', 'NotSupportedError'].includes((e as { name?: string } | null)?.name ?? '')) return TEXT.decode; // the browser's decoder refused the file
  if (e instanceof ToolError) {
    if (e.kind === 'worker_crash') return TEXT.oom;
    if (e.kind === 'load_failed') return TEXT.engine; // the script of the worker did not arrive
    if (e.kind in TEXT) return TEXT[e.kind as SttErrorKind];
    return TEXT.failed;
  }
  return TEXT.failed;
}
export const sttErrorTexts = TEXT;

/** Whether this browser can run the engine at all. */
export function engineSupport(env: { WebAssembly?: unknown; caches?: unknown; Worker?: unknown }): boolean {
  return !!env.WebAssembly && !!env.caches && !!env.Worker;
}
