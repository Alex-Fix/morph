import { BgError, BgFailure, looksLikeNotInstalled } from './bg-model';

/** A download that delivers no bytes for this long counts as interrupted. */
export const STALL_MS = 30000;

export interface DownloadOptions {
  signal?: AbortSignal;
  onProgress?: (savedBytes: number) => void;
  stallMs?: number;
  fetchFn?: (url: string, init: RequestInit) => Promise<Response>;
}

export const failureForStatus = (status: number): BgFailure => (status === 404 || status === 403 || status === 410 ? 'not-installed' : 'interrupted');

/**
 * Reads one file from this site, reporting progress, and returns its bytes. Fails with a BgError the page can show: not installed
 * (404, or the app's own page served in its place), interrupted (network error or no data for `stallMs`), corrupt (wrong length).
 * A cancel through `signal` rejects with the AbortError, which the caller treats as "stopped by the visitor".
 */
export async function downloadBytes(url: string, expectedBytes: number, opts: DownloadOptions = {}): Promise<Uint8Array> {
  const { signal, onProgress, stallMs = STALL_MS } = opts;
  const doFetch = opts.fetchFn ?? ((u: string, init: RequestInit) => fetch(u, init));
  const file = new AbortController();
  const onCancel = () => file.abort();
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  signal?.addEventListener('abort', onCancel, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stalled: (e: Error) => void = () => undefined;
  const stall = new Promise<never>((_, reject) => { stalled = reject; });
  stall.catch(() => undefined);
  const kick = () => { clearTimeout(timer); timer = setTimeout(() => { stalled(new BgError('interrupted')); file.abort(); }, stallMs); };
  const rethrow = (e: unknown): never => { throw signal?.aborted || e instanceof BgError ? e : new BgError('interrupted'); };
  try {
    kick();
    let res: Response;
    try { res = await Promise.race([doFetch(url, { signal: file.signal, credentials: 'omit' }), stall]); } catch (e) { return rethrow(e); }
    if (!res.ok || !res.body) throw new BgError(failureForStatus(res.status));
    if (looksLikeNotInstalled(res.headers.get('content-type'))) throw new BgError('not-installed');
    const reader = res.body.getReader();
    const bytes = new Uint8Array(expectedBytes);
    let got = 0;
    try {
      for (;;) {
        const { done, value } = await Promise.race([reader.read(), stall]);
        if (done) break;
        kick();
        if (got + value.length > expectedBytes) throw new BgError('corrupt');
        bytes.set(value, got);
        got += value.length;
        onProgress?.(got);
      }
    } catch (e) {
      void reader.cancel().catch(() => undefined);
      return rethrow(e);
    }
    if (got !== expectedBytes) throw new BgError('corrupt');
    return bytes;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onCancel);
  }
}
