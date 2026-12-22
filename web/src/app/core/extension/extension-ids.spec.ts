import { describe, expect, it } from 'vitest';
import {
  CHROME_STORE_ID,
  DEV_EXTENSION_ID,
  EXTENSION_ID_PATTERN,
  MORPH_ORIGIN,
  STORE_EXTENSION_IDS,
  STORE_LISTING_LIVE,
  STORE_LISTING_URL,
  acceptedExtensionIds,
  defaultExtensionIds,
} from './extension-ids';

/**
 * The PUBLIC key of the Chrome Web Store item (base64 DER, from the developer dashboard's Package tab; not secret). The store holds
 * the matching private key and the store build carries no `key`; this constant is only used here to check CHROME_STORE_ID.
 */
const STORE_PUBLIC_KEY =
  'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAwWRPm1HFDUwYxaZB4jo3UDJJSef6So2ZJk0gvD3ztYbgOWlgZR7B5UfrjeaRpqcKMzG/9J0VRgXN00XUJIqGgP0hPY2XG9KvNT6aAp2+JpCd1CCN0NvM+0qvfloFdWrb+rpoPS9SGDxGo8BJYsFO6la+NGIKtwKRRqFhvA3ZxitF33neHvUjbnL7wqhEuLv3J7xfaAhCXdJUGdhs2ZG/2oqwIg8ZRM40wLKVULmYXz+N28TOWcPzHhjBJK6CQO+8+GkrzKIt+3BPpjS3NTXzVeTRn2G4jYooJbTRxXy2GkoCIVVbpYs2xSqSaTowxHyfy7rrwtLpNEGWUiCtsLvXKwIDAQAB';

/** A Chrome extension id: sha256 of the DER public key, first 16 bytes, each hex digit mapped to a to p. */
async function extensionIdOf(base64Der: string): Promise<string> {
  const der = Uint8Array.from(atob(base64Der), (c) => c.charCodeAt(0));
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', der)).slice(0, 16);
  return Array.from(hash, (b) => String.fromCharCode(97 + (b >> 4)) + String.fromCharCode(97 + (b & 15))).join('');
}

/** Reads a repo file as text. The tests run from web/; node:fs is loaded dynamically so the browser tsconfig needs no node types. */
async function readRepoFile(path: string): Promise<string> {
  const name = 'node:fs';
  const fs = (await import(/* @vite-ignore */ name)) as { readFileSync(p: string, enc: string): string };
  return fs.readFileSync(path, 'utf8');
}

describe('accepted extension ids', () => {
  it('has exactly the Chrome Web Store id as the store list', () => {
    expect(CHROME_STORE_ID).toBe('mhjaaekinpgomcahnpajockmnbookajk');
    expect(STORE_EXTENSION_IDS).toEqual([CHROME_STORE_ID]);
    expect(STORE_LISTING_URL).toBe('https://chromewebstore.google.com/detail/mhjaaekinpgomcahnpajockmnbookajk');
  });
  it('has only ids shaped like extension ids', () => {
    for (const id of [DEV_EXTENSION_ID, CHROME_STORE_ID, ...STORE_EXTENSION_IDS]) expect(id).toMatch(EXTENSION_ID_PATTERN);
  });
  it('accepts exactly the store ids in a production build, never the development id', () => {
    expect(defaultExtensionIds(false)).toEqual([...STORE_EXTENSION_IDS]);
    expect(defaultExtensionIds(false)).not.toContain(DEV_EXTENSION_ID);
    expect(acceptedExtensionIds(defaultExtensionIds(false))).toEqual([...STORE_EXTENSION_IDS]);
  });
  it('tries the development id first, then the store id, in a development build', () => {
    expect(defaultExtensionIds(true)).toEqual([DEV_EXTENSION_ID, CHROME_STORE_ID]);
    expect(acceptedExtensionIds(defaultExtensionIds(true))).toEqual([DEV_EXTENSION_ID, CHROME_STORE_ID]);
    // The tests run as a development build.
    expect(acceptedExtensionIds()).toEqual([DEV_EXTENSION_ID, CHROME_STORE_ID]);
  });
  it('only points to the listing when production has an id to talk to', () => {
    expect(typeof STORE_LISTING_LIVE).toBe('boolean');
    if (STORE_LISTING_LIVE) expect(acceptedExtensionIds(defaultExtensionIds(false)).length).toBeGreaterThan(0);
  });
  it('drops anything that is not shaped like an extension id, and duplicates', () => {
    const good = 'abcdefghijklmnopabcdefghijklmnop';
    expect(acceptedExtensionIds([good, good, 'short', 'ABCDEFGHIJKLMNOPABCDEFGHIJKLMNOP', 'qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq', ''])).toEqual([good]);
    expect(acceptedExtensionIds([])).toEqual([]);
  });
  it('has the dev id that the public key of the extension build gives (sha256 of the DER key, first 16 bytes, hex as a-p)', async () => {
    const src = await readRepoFile('../extension/src/manifest.ts');
    const key = /DEV_KEY =\s*"([^"]+)"/.exec(src)?.[1];
    expect(key).toBeTruthy();
    expect(DEV_EXTENSION_ID).toBe(await extensionIdOf(key!));
  });
  it('has the store id that the public key of the Chrome Web Store item gives', async () => {
    expect(CHROME_STORE_ID).toBe(await extensionIdOf(STORE_PUBLIC_KEY));
  });
  it('has the production origin the extension accepts (extension/src/origins.ts)', async () => {
    const src = await readRepoFile('../extension/src/origins.ts');
    const origin = /export const MORPH_ORIGIN =\s*"([^"]+)"/.exec(src)?.[1];
    expect(origin).toBe('https://morph.alexfix.dev');
    expect(MORPH_ORIGIN).toBe(origin);
  });
});
