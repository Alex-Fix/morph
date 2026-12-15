export interface HeavyFile { url: string; size: number }
export interface HeavyList { files: HeavyFile[]; bytes: number }
export interface Estimate { usage?: number; quota?: number }
export interface Connection { saveData?: boolean; effectiveType?: string }

export type Blocker = 'saver' | 'storage' | null;

export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '0 B';
  if (n < 1024) return `${Math.round(n)} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1073741824) return `${(n / 1048576).toFixed(n < 10485760 ? 1 : 0)} MB`;
  return `${(n / 1073741824).toFixed(1)} GB`;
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

/** Only the service worker's own caches are touched, never other data. */
export const isSwCache = (name: string): boolean => name.startsWith('ngsw:');

/** The large engines that are saved on request: ffmpeg (video and audio) and the speech runtime. */
export const isEngineCache = (name: string): boolean => isSwCache(name) && /:assets:(ffmpeg-core|ort-wasm):/.test(name);
