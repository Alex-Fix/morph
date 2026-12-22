import { describe, expect, it } from 'vitest';
import { lockdownScope, REMOVED_GLOBALS } from './scope-lockdown';

describe('lockdown', () => {
  it('removes the network and storage from a scope', () => {
    const scope: Record<string, unknown> = { fetch: () => 1, XMLHttpRequest: class {}, WebSocket: class {}, importScripts: () => 1, Worker: class {}, indexedDB: {}, caches: {}, EventSource: class {}, Math, keep: 1 };
    expect(lockdownScope(scope)).toEqual([]);
    for (const k of REMOVED_GLOBALS) expect(k in scope, k).toBe(false);
    expect(scope['keep']).toBe(1);
    expect(scope['Math']).toBe(Math);
  });
  it('shadows a property that lives on a prototype', () => {
    const proto = { fetch: () => 1 };
    const scope = Object.create(proto) as Record<string, unknown>;
    expect(lockdownScope(scope)).toEqual([]);
    expect(typeof scope['fetch']).toBe('undefined');
  });
  it('deletes an own property and ignores a scope without a prototype', () => {
    const scope = {};
    Object.defineProperty(scope, 'fetch', { value: () => 1, configurable: true });
    const frozen = Object.create(null) as Record<string, unknown>;
    expect(lockdownScope(scope)).toEqual([]);
    expect('fetch' in scope).toBe(false);
    expect(lockdownScope(frozen)).toEqual([]);
  });
  it('reports a property it cannot touch', () => {
    const scope = {};
    Object.defineProperty(scope, 'fetch', { value: () => 1, configurable: false });
    expect(lockdownScope(scope)).toEqual(['fetch']);
  });
  it('removes navigator calls from the prototype too', () => {
    const proto = { sendBeacon: () => 1, storage: {}, storageBuckets: {}, userAgent: 'x' };
    const scope = { navigator: Object.create(proto) };
    lockdownScope(scope);
    expect('sendBeacon' in proto).toBe(false);
    expect('storage' in proto).toBe(false);
    expect('storageBuckets' in proto).toBe(false);
    expect(scope.navigator.userAgent).toBe('x');
  });
  it('removes the globals from every level of the prototype chain, not only from the instance', () => {
    const base = { fetch: () => 1, importScripts: () => 1, indexedDB: {}, caches: {} };
    const mid = Object.create(base) as Record<string, unknown>;
    mid['XMLHttpRequest'] = class {};
    const scope = Object.create(mid) as Record<string, unknown>;
    scope['WebSocket'] = class {};
    expect(lockdownScope(scope)).toEqual([]);
    for (const k of REMOVED_GLOBALS) {
      expect(k in scope, k).toBe(false);
      expect(k in base, `${k} on the prototype`).toBe(false);
    }
    expect(Object.prototype.hasOwnProperty.call(mid, 'XMLHttpRequest')).toBe(false);
  });
  it('removes the old file system API of Chromium', () => {
    const names = ['webkitRequestFileSystem', 'webkitRequestFileSystemSync', 'webkitResolveLocalFileSystemURL', 'webkitResolveLocalFileSystemSyncURL'];
    const scope = Object.create(Object.fromEntries(names.map((n) => [n, () => 1]))) as Record<string, unknown>;
    expect(lockdownScope(scope)).toEqual([]);
    for (const n of names) expect(typeof scope[n], n).toBe('undefined');
  });
  it('removes extra names a sandbox asks for, on the instance and the prototype', () => {
    const proto = { fonts: {}, FontFace: class {} };
    const scope = Object.create(proto) as Record<string, unknown>;
    scope['fetchLater'] = () => 1;
    expect(lockdownScope(scope, ['fonts', 'FontFace', 'fetchLater', 'WebSocketStream'])).toEqual([]);
    for (const k of ['fonts', 'FontFace', 'fetchLater', 'WebSocketStream']) expect(typeof scope[k], k).toBe('undefined');
    expect('fonts' in proto).toBe(false);
  });
});
