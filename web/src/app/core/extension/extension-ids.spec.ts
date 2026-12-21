import { describe, expect, it } from 'vitest';
import { DEV_EXTENSION_ID, STORE_EXTENSION_IDS, acceptedExtensionIds, defaultExtensionIds } from './extension-ids';

describe('accepted extension ids', () => {
  it('lists the dev id first and keeps an (initially empty) slot for store ids', () => {
    expect(acceptedExtensionIds()[0]).toBe(DEV_EXTENSION_ID);
    expect(Array.isArray(STORE_EXTENSION_IDS)).toBe(true);
  });
  it('leaves the development id out of a production build', () => {
    expect(defaultExtensionIds(true)[0]).toBe(DEV_EXTENSION_ID);
    expect(defaultExtensionIds(false)).not.toContain(DEV_EXTENSION_ID);
    expect(defaultExtensionIds(false)).toEqual([...STORE_EXTENSION_IDS]);
    expect(acceptedExtensionIds(defaultExtensionIds(false))).not.toContain(DEV_EXTENSION_ID);
  });
  it('drops anything that is not shaped like an extension id, and duplicates', () => {
    const good = 'abcdefghijklmnopabcdefghijklmnop';
    expect(acceptedExtensionIds([good, good, 'short', 'ABCDEFGHIJKLMNOPABCDEFGHIJKLMNOP', 'qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq', ''])).toEqual([good]);
    expect(acceptedExtensionIds([])).toEqual([]);
  });
  it('has the dev id that the public key of the extension build gives (sha256 of the DER key, first 16 bytes, hex as a-p)', async () => {
    // The tests run from web/; node:fs is loaded dynamically so the browser tsconfig needs no node types.
    const name = 'node:fs';
    const fs = (await import(/* @vite-ignore */ name)) as { readFileSync(p: string, enc: string): string };
    const src = fs.readFileSync('../extension/src/manifest.ts', 'utf8');
    const key = /DEV_KEY =\s*"([^"]+)"/.exec(src)?.[1];
    expect(key).toBeTruthy();
    const der = Uint8Array.from(atob(key!), (c) => c.charCodeAt(0));
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', der)).slice(0, 16);
    const id = Array.from(hash, (b) => String.fromCharCode(97 + (b >> 4)) + String.fromCharCode(97 + (b & 15))).join('');
    expect(DEV_EXTENSION_ID).toBe(id);
  });
});
