/** Pure parts of the extension handoff (docs/design/extension/protocol.md): no Angular, no DOM. */

export const PROTOCOL_VERSION = 1;
export const MAX_TEXT_BYTES = 5_000_000;
export const MAX_IMAGE_BYTES = 25_000_000;
export const IMAGE_MIMES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif', 'image/bmp'] as const;
export type ImageMime = (typeof IMAGE_MIMES)[number];
/** `blocked`: a screenshot of a page the browser does not let extensions capture (chrome://, the Web Store). */
export type ExtensionError = 'gone' | 'too_large' | 'unreadable' | 'unsupported' | 'blocked';

const MIME_EXT: Record<ImageMime, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif', 'image/bmp': 'bmp' };

/** `page`, `link`: the text is the address of the page or of a link (the QR entries). `entered`: typed or pasted in the extension, so it is not from the page. */
export type Via = 'page' | 'link' | 'entered';

/** What came over, validated. Images are raw bytes; the page turns them into a File. */
export type Arrival =
  | { kind: 'text'; text: string; tool?: string | undefined; host?: string | undefined; putback?: string | undefined; via?: Via | undefined }
  | { kind: 'image'; mime: ImageMime; bytes: Uint8Array<ArrayBuffer>; name: string; tool?: string | undefined; host?: string | undefined; via?: 'entered' | undefined };

export type Parsed = { ok: true; arrival: Arrival } | { ok: false; error: ExtensionError };

export interface Fragment { id: string; tool?: string | undefined }

const ID = /^[A-Za-z0-9_-]{16,64}$/;
const TOOL = /^[a-z0-9-]{1,32}$/;

/** Reads `#x=<id>&tool=<toolId>`. Returns null when there is no usable one-time id. */
export function parseFragment(hash: string): Fragment | null {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  const id = p.get('x');
  if (!id || !ID.test(id)) return null;
  const tool = p.get('tool');
  return { id, tool: tool && TOOL.test(tool) ? tool : undefined };
}

/** An `x` that is there but is not a usable id: the link was cut off or mistyped. Nothing is asked of the extension then. */
export function hasBrokenId(hash: string): boolean {
  return new URLSearchParams(hash.replace(/^#/, '')).has('x') && parseFragment(hash) === null;
}

/** The address without the fragment (the one-time id must not stay in the address bar or the history). */
export function withoutFragment(loc: { pathname: string; search: string }): string {
  return loc.pathname + loc.search;
}

/** Most ids per list sent to the extension (Morph's own limits are 24 favorites and 6 recent). */
export const MAX_SYNC_IDS = 24;

/** The message that tells the extension which tools to show first in its menus: tool ids only, never content. */
export function toolsRequest(pinned: readonly string[], recent: readonly string[]): { v: 1; type: 'morph.tools'; pinned: string[]; recent: string[] } {
  return { v: PROTOCOL_VERSION, type: 'morph.tools', pinned: pinned.slice(0, MAX_SYNC_IDS), recent: recent.slice(0, MAX_SYNC_IDS) };
}

export function requestFor(id: string): { v: 1; type: 'morph.take'; id: string } {
  return { v: PROTOCOL_VERSION, type: 'morph.take', id };
}

/** The content-free question whether the extension is there (docs/design/2026-12-22-get-extension.md). */
export function pingRequest(): { v: 1; type: 'morph.ping' } {
  return { v: PROTOCOL_VERSION, type: 'morph.ping' };
}

/** Any well-formed answer means the extension is there: one that does not know the ping says `unsupported`. */
export function isPresenceAnswer(raw: unknown): boolean {
  if (typeof raw !== 'object' || raw === null) return false;
  const r = raw as Record<string, unknown>;
  return r['v'] === PROTOCOL_VERSION && typeof r['ok'] === 'boolean';
}

/** Decodes standard base64 strictly, refusing anything whose decoded size would pass `maxBytes`. Null when it is not valid base64. */
export function decodeBase64(b64: string, maxBytes: number): Uint8Array<ArrayBuffer> | 'too_large' | null {
  if (b64.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(b64)) return null;
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  const size = (b64.length / 4) * 3 - pad;
  if (size > maxBytes) return 'too_large';
  let bin: string;
  try { bin = atob(b64); } catch { return null; }
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const startsWith = (b: Uint8Array, sig: readonly number[], at = 0) => sig.every((v, i) => b[at + i] === v);

/** Whether the first bytes fit the claimed type, so a mislabelled blob is not handed to an image tool. */
export function sniffsAs(mime: ImageMime, b: Uint8Array): boolean {
  switch (mime) {
    case 'image/png': return startsWith(b, [0x89, 0x50, 0x4e, 0x47]);
    case 'image/jpeg': return startsWith(b, [0xff, 0xd8, 0xff]);
    case 'image/gif': return startsWith(b, [0x47, 0x49, 0x46, 0x38]);
    case 'image/bmp': return startsWith(b, [0x42, 0x4d]);
    case 'image/webp': return startsWith(b, [0x52, 0x49, 0x46, 0x46]) && startsWith(b, [0x57, 0x45, 0x42, 0x50], 8);
    case 'image/avif': return startsWith(b, [0x66, 0x74, 0x79, 0x70], 4);
  }
}

const HOST = /^[A-Za-z0-9.-]{1,253}$/;
/** The host name is shown as plain text only; anything that is not a plain host name is dropped. */
export function cleanHost(source: unknown): string | undefined {
  const h = (source as { host?: unknown } | null)?.host;
  return typeof h === 'string' && HOST.test(h) ? h : undefined;
}

/** A safe display and file name: no path, no control characters, a short length and an extension that fits the type. */
export function imageName(name: unknown, mime: ImageMime): string {
  const ext = MIME_EXT[mime];
  const base = typeof name === 'string' ? name.replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, '').trim().slice(0, 80) : '';
  if (!base || base.startsWith('.')) return `image.${ext}`;
  const okExt = mime === 'image/jpeg' ? /\.jpe?g$/i : new RegExp(`\\.${ext}$`, 'i');
  return okExt.test(base) ? base : `${base.replace(/\.[A-Za-z0-9]{1,5}$/, '')}.${ext}`;
}

const ERRORS: readonly string[] = ['gone', 'too_large', 'unreadable', 'unsupported', 'blocked'];

/** Strict check of one response from the extension. Anything unexpected is `unsupported`; a damaged image is `unreadable`. */
export function validateResponse(raw: unknown): Parsed {
  if (typeof raw !== 'object' || raw === null) return { ok: false, error: 'unsupported' };
  const r = raw as Record<string, unknown>;
  if (r['v'] !== PROTOCOL_VERSION) return { ok: false, error: 'unsupported' };
  if (r['ok'] === false) return { ok: false, error: typeof r['error'] === 'string' && ERRORS.includes(r['error']) ? (r['error'] as ExtensionError) : 'unsupported' };
  if (r['ok'] !== true) return { ok: false, error: 'unsupported' };
  const tool = typeof r['tool'] === 'string' && TOOL.test(r['tool']) ? r['tool'] : undefined;
  const host = cleanHost(r['source']);
  const entered = r['via'] === 'entered' ? 'entered' : undefined;
  if (r['kind'] === 'text') {
    const text = r['text'];
    if (typeof text !== 'string' || text.length === 0) return { ok: false, error: 'unsupported' };
    if (text.length > MAX_TEXT_BYTES || (text.length * 3 > MAX_TEXT_BYTES && new TextEncoder().encode(text).length > MAX_TEXT_BYTES)) return { ok: false, error: 'too_large' };
    return { ok: true, arrival: { kind: 'text', text, tool, host, putback: cleanPutbackId(r['putback']), via: r['via'] === 'page' || r['via'] === 'link' ? r['via'] : entered } };
  }
  if (r['kind'] === 'image') {
    const mime = r['mime'];
    const b64 = r['base64'];
    if (typeof mime !== 'string' || !(IMAGE_MIMES as readonly string[]).includes(mime) || typeof b64 !== 'string' || b64.length === 0) return { ok: false, error: 'unreadable' };
    const bytes = decodeBase64(b64, MAX_IMAGE_BYTES);
    if (bytes === 'too_large') return { ok: false, error: 'too_large' };
    if (!bytes || bytes.length === 0 || !sniffsAs(mime as ImageMime, bytes)) return { ok: false, error: 'unreadable' };
    return { ok: true, arrival: { kind: 'image', mime: mime as ImageMime, bytes, name: imageName(r['name'], mime as ImageMime), tool, host, via: entered } };
  }
  return { ok: false, error: 'unsupported' };
}

const PUTBACK_ID = /^[A-Za-z0-9_-]{22}$/;
/** The one-time id for putting a result back into the page's field; anything that is not shaped like one is dropped (no button). */
export function cleanPutbackId(raw: unknown): string | undefined {
  const id = (raw as { id?: unknown } | null)?.id;
  return typeof id === 'string' && PUTBACK_ID.test(id) ? id : undefined;
}

/** Why a put-back did not happen. Nothing was written in any of these cases. */
export type PutbackError = 'gone' | 'changed' | 'inactive' | 'too_large' | 'unsupported';
const PUTBACK_ERRORS: readonly string[] = ['gone', 'changed', 'inactive', 'too_large', 'unsupported'];

export type PutbackParsed = { ok: true } | { ok: false; error: PutbackError };

export function putbackRequest(id: string, text: string): { v: 1; type: 'morph.putback'; id: string; text: string } {
  return { v: PROTOCOL_VERSION, type: 'morph.putback', id, text };
}

/** Strict check of the extension's answer to a put-back; anything unexpected is `unsupported` (an older extension says so too). */
export function validatePutbackResponse(raw: unknown): PutbackParsed {
  if (typeof raw !== 'object' || raw === null) return { ok: false, error: 'unsupported' };
  const r = raw as Record<string, unknown>;
  if (r['v'] !== PROTOCOL_VERSION) return { ok: false, error: 'unsupported' };
  if (r['ok'] === true) return { ok: true };
  if (r['ok'] === false) return { ok: false, error: typeof r['error'] === 'string' && PUTBACK_ERRORS.includes(r['error']) ? (r['error'] as PutbackError) : 'unsupported' };
  return { ok: false, error: 'unsupported' };
}

/** Size bands for stats: never the exact size. */
export function sizeBand(bytes: number): number {
  if (bytes <= 0) return 0;
  let band = 1024;
  while (band * 4 <= bytes) band *= 4;
  return bytes < 1024 ? 0 : band;
}
