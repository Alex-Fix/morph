import { BGREMOVE_CACHE } from '../../core/offline/offline';

/**
 * The background-removal model: U-2-Netp (Apache-2.0, 4.6 MB), the small variant of U-2-Net. It is NOT part of the build and is
 * never fetched from another site: deploy/fetch-models.sh puts it on our own server (pinned Hugging Face revision, checked
 * against deploy/models.sha256) and nginx serves it under /models/. A spec checks that this file and models.sha256 agree.
 */
export interface BgModel {
  id: string;
  /** Folder under /models/. The first 7 characters of the pinned revision are part of the name, so a changed file gets a new address (nginx caches /models/ as immutable). */
  folder: string;
  /** Path inside the folder. */
  file: string;
  /** Exact size in bytes, shown before the download and checked after it. */
  bytes: number;
  /** sha256 of the file; the downloaded bytes are checked against it before the model is used. */
  sha256: string;
  /** The model takes a square picture of this many pixels. */
  size: number;
  mean: readonly [number, number, number];
  std: readonly [number, number, number];
}

export const BG_MODEL: BgModel = {
  id: 'u2netp',
  folder: 'u2netp-7112208',
  file: 'onnx/model.onnx',
  bytes: 4574861,
  sha256: '309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8',
  size: 320,
  mean: [0.485, 0.456, 0.406],
  std: [0.229, 0.224, 0.225],
};

/** Where the model is served from. Absolute on purpose: the app can be opened under a language prefix such as /pl/. */
export const BG_MODELS_URL = '/models/';
export const bgModelUrl = (m: BgModel = BG_MODEL): string => `${BG_MODELS_URL}${m.folder}/${m.file}`;

/** The browser cache that holds the downloaded model (own cache, like the speech models; "Remove all offline data" on /offline deletes it too). */
export const BG_CACHE = BGREMOVE_CACHE;

export async function sha256Hex(bytes: ArrayBuffer | Uint8Array, subtle: Pick<SubtleCrypto, 'digest'> = crypto.subtle): Promise<string> {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const digest = new Uint8Array(await subtle.digest('SHA-256', data as Uint8Array<ArrayBuffer>));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** What can go wrong while getting or running the model; each has a text the page shows (translated there). */
export type BgFailure = 'not-installed' | 'interrupted' | 'corrupt' | 'storage' | 'unsupported' | 'memory' | 'engine' | 'image' | 'too-large' | 'type';

export const BG_FAILURE_TEXT: Record<BgFailure, string> = {
  'not-installed': 'The background-removal model is not installed on this server.',
  interrupted: 'The model download was interrupted. Check your connection and try again.',
  corrupt: 'The downloaded model was incomplete or damaged. Try again.',
  storage: 'There is not enough free storage on this device for the model.',
  unsupported: 'This browser cannot run the model. It needs WebAssembly.',
  memory: 'This device ran out of memory. Try a smaller image or close other tabs.',
  engine: 'The model could not run. Reload the page and try again.',
  image: 'This image could not be read.',
  'too-large': 'This image is too large. The limit is 25 MB.',
  type: 'Only PNG, JPEG and WebP images are supported.',
};

export class BgError extends Error {
  constructor(readonly failure: BgFailure) { super(BG_FAILURE_TEXT[failure]); this.name = 'BgError'; }
}

/** Maps what a failed model run threw to a failure kind: out-of-memory messages are recognised, anything else is a generic engine error. */
export function classifyRunError(e: unknown): BgFailure {
  if (e instanceof BgError) return e.failure;
  const text = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  if (/memory|alloc|out of bounds|RangeError|abort\(/i.test(text)) return 'memory';
  return 'engine';
}

/** What a failed decode of the picture threw: running out of memory (or a picture too big to hold) is told apart from an unreadable file. */
export function classifyDecodeError(e: unknown): BgFailure {
  const name = (e as { name?: string } | null)?.name ?? '';
  if (e instanceof RangeError || name === 'RangeError' || name === 'NotReadableError' || name === 'QuotaExceededError') return 'memory';
  if (/memory|alloc/i.test(e instanceof Error ? e.message : '')) return 'memory';
  return 'image';
}

/** The server may answer 200 with the app's own page for a missing file. */
export function looksLikeNotInstalled(contentType: string | null): boolean {
  return (contentType ?? '').toLowerCase().startsWith('text/html');
}
