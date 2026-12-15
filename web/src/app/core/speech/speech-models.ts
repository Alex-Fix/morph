/**
 * The speech-to-text models (Whisper, quantized to 8 bit). They are NOT part of the build and are never fetched from
 * another site: deploy/fetch-models.sh puts them on our own server and nginx serves them under /models/.
 * The sizes below are the exact byte counts of those files (deploy/models.sha256 lists the same files), and a spec checks both lists agree.
 */
export type SpeechModelId = 'tiny' | 'base';

export interface SpeechFile { path: string; size: number }
export interface SpeechModel {
  id: SpeechModelId;
  /** The folder under /models/ and the model name the library is given. The first 7 characters of the pinned Hugging Face revision are part of the name, so a changed file always gets a new address (nginx caches /models/ as immutable). */
  folder: string;
  /** English UI texts (translated by the pages). */
  name: string;
  hint: string;
  files: readonly SpeechFile[];
  bytes: number;
}

/** Where the model folders are served from. Absolute on purpose: the app can be opened under a language prefix such as /pl/. */
export const MODELS_URL = '/models/';
/** The browser cache that holds the downloaded models. It is not a service worker cache, so clearing the offline data leaves it alone. */
export const SPEECH_CACHE = 'morph-speech-models-v2';
/** Caches of earlier versions, deleted when found (their folders had no revision in the name). */
export const OLD_SPEECH_CACHES: readonly string[] = ['morph-speech-models-v1'];

const make = (id: SpeechModelId, revision: string, name: string, hint: string, files: [string, number][]): SpeechModel => {
  const folder = `whisper-${id}-${revision.slice(0, 7)}`;
  const list = files.map(([path, size]) => ({ path, size }));
  return { id, folder, name, hint, files: list, bytes: list.reduce((n, f) => n + f.size, 0) };
};

export const SPEECH_MODELS: readonly SpeechModel[] = [
  make('tiny', '5332fcc35e32a33b86612b9a57a89be7906102b1', 'Fast (Whisper tiny)', 'Quicker, less accurate. Good for clear speech.', [
    ['config.json', 2248], ['generation_config.json', 3716], ['preprocessor_config.json', 339], ['tokenizer.json', 2480466], ['tokenizer_config.json', 282683],
    ['onnx/encoder_model_quantized.onnx', 10124910], ['onnx/decoder_model_merged_quantized.onnx', 30727765],
  ]),
  make('base', '64da57285918e20ea79ea5c88eed7197933abaa8', 'Better (Whisper base)', 'About twice as slow, noticeably more accurate.', [
    ['config.json', 2248], ['generation_config.json', 3776], ['preprocessor_config.json', 339], ['tokenizer.json', 2480466], ['tokenizer_config.json', 282683],
    ['onnx/encoder_model_quantized.onnx', 23200850], ['onnx/decoder_model_merged_quantized.onnx', 53707539],
  ]),
];

export const modelById = (id: string): SpeechModel | undefined => SPEECH_MODELS.find((m) => m.id === id);
export const modelFileUrl = (m: SpeechModel, path: string): string => `${MODELS_URL}${m.folder}/${path}`;

export type ModelStatus = 'missing' | 'downloading' | 'ready' | 'failed';

/** What went wrong while saving a model, as a message that is safe to show. Never includes a URL. */
export type DownloadFailure = 'not-installed' | 'interrupted' | 'storage' | 'unsupported' | 'corrupt';

const FAILURE_TEXT: Record<DownloadFailure, string> = {
  'not-installed': 'The speech model is not installed on this server.',
  interrupted: 'The download was interrupted. Check your connection and try again; files that are already saved are kept.',
  storage: 'There is not enough free storage on this device for the speech model.',
  unsupported: 'This browser cannot run speech to text. It needs WebAssembly and the Cache API.',
  corrupt: 'A downloaded file was incomplete or damaged. Try again.',
};
export const failureText = (f: DownloadFailure): string => FAILURE_TEXT[f];

export class ModelDownloadError extends Error {
  constructor(readonly failure: DownloadFailure) { super(failureText(failure)); this.name = 'ModelDownloadError'; }
}

/** Maps an HTTP status or a thrown error to a failure kind. */
export function classifyFailure(e: unknown, status?: number): DownloadFailure {
  if (e instanceof ModelDownloadError) return e.failure;
  if (status === 404 || status === 403 || status === 410) return 'not-installed';
  if (e instanceof DOMException && e.name === 'QuotaExceededError') return 'storage';
  return 'interrupted';
}

/** The file served for a missing path can be the app's own index.html (some hosts answer 200 for any address). */
export function looksLikeNotInstalled(contentType: string | null, path: string): boolean {
  const ct = (contentType ?? '').toLowerCase();
  return ct.startsWith('text/html') && !path.endsWith('.html');
}

/** Overall progress over all files of a model, 0..1, from the bytes saved so far. */
export const modelProgress = (m: SpeechModel, savedBytes: number): number => Math.min(1, Math.max(0, savedBytes / m.bytes));
