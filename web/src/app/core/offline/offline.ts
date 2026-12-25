export interface HeavyFile { url: string; size: number }
export interface HeavyList { files: HeavyFile[]; bytes: number }
export interface Estimate { usage?: number; quota?: number }
export interface Connection { saveData?: boolean; effectiveType?: string }

export type Blocker = 'saver' | 'storage' | null;

/** With a language, the decimal separator is the one of that language. */
export function formatBytes(n: number, lang?: string): string {
  const fixed = (x: number, digits: number) => (lang ? x.toLocaleString(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false }) : x.toFixed(digits));
  if (!Number.isFinite(n) || n < 0) return '0 B';
  if (n < 1024) return `${Math.round(n)} B`;
  if (n < 1048576) return `${fixed(n / 1024, 0)} KB`;
  if (n < 1073741824) return `${fixed(n / 1048576, n < 10485760 ? 1 : 0)} MB`;
  return `${fixed(n / 1073741824, 1)} GB`;
}

/** Reads the list written by scripts/offline.mjs. Anything unexpected becomes an empty list, never an exception. */
export function parseHeavyList(raw: unknown): HeavyList {
  const files = Array.isArray((raw as { files?: unknown })?.files) ? (raw as { files: unknown[] }).files : [];
  const ok = files.filter((f): f is HeavyFile => typeof (f as HeavyFile)?.url === 'string' && (f as HeavyFile).url.startsWith('/') && !(f as HeavyFile).url.startsWith('//') && typeof (f as HeavyFile).size === 'number' && (f as HeavyFile).size >= 0);
  return { files: ok, bytes: ok.reduce((n, f) => n + f.size, 0) };
}

/** Why the download should not start without asking: a data saver or slow link, or not enough room (needs 1.5x the size). */
export function blocker(needed: number, est: Estimate, conn?: Connection): Blocker {
  if (est.quota !== undefined && est.usage !== undefined && est.quota - est.usage < needed * 1.5) return 'storage';
  if (conn?.saveData || (conn?.effectiveType && /^(slow-2g|2g)$/.test(conn.effectiveType))) return 'saver';
  return null;
}

/** Why offline use and installing cannot work here, if they cannot. */
export type OfflineBlock = 'insecure' | 'browser' | 'dev' | null;

/**
 * Browsers only offer service workers (offline use) and installing on a secure address: https with a trusted certificate, or http://localhost.
 * A development copy never registers the service worker. Checked in this order, because the first reason is the one the visitor can act on.
 */
export function offlineBlock(win: { isSecureContext?: boolean; navigator: { serviceWorker?: unknown }; caches?: unknown }, dev: boolean): OfflineBlock {
  if (win.isSecureContext === false) return 'insecure';
  if (!('serviceWorker' in win.navigator) || !win.navigator.serviceWorker || !win.caches) return 'browser';
  return dev ? 'dev' : null;
}

/** The sentence that explains a block. English; the pages translate it. */
export const OFFLINE_BLOCK_TEXT: Record<Exclude<OfflineBlock, null>, string> = {
  insecure: 'Offline use and installing as an app need a secure address: https with a certificate your browser trusts, or http://localhost. This address is not secure, so your browser switches them off.',
  browser: 'This browser cannot save Morph for offline use.',
  dev: 'This is a development copy of Morph. It does not save itself for offline use or offer installing; the production version does.',
};

/** Only the service worker's own caches are touched, never other data. */
export const isSwCache = (name: string): boolean => name.startsWith('ngsw:');

/** The browser cache that holds the Background remover's model (the tool keeps it there; "Remove all offline data" deletes it too). */
export const BGREMOVE_CACHE = 'morph-bgremove-model-v1';
/** The browser cache that holds the model of the Notes tab of the Audio tool, for the same reasons. */
export const NOTES_CACHE = 'morph-notes-model-v1';
/** The browser cache that holds the models for piano recordings (Notes tab too). They are large, so they are kept apart from the small one. */
export const PIANO_CACHE = 'morph-piano-models-v1';
/** The browser cache that holds the piano sound the notes are played with. */
export const SAMPLES_CACHE = 'morph-piano-samples-v1';

/** The large engines that are saved on request: ffmpeg (video and audio) and the speech runtime. */
export const isEngineCache = (name: string): boolean => isSwCache(name) && /:assets:(ffmpeg-core|ort-wasm):/.test(name);
