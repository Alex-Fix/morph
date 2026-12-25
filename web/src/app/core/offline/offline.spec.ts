import { describe, expect, it } from 'vitest';
import { blocker, formatBytes, isEngineCache, isSwCache, offlineBlock, parseHeavyList } from './offline';

describe('offline helpers', () => {
  it('formats sizes', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(2048)).toBe('2 KB');
    expect(formatBytes(5 * 1048576)).toBe('5.0 MB');
    expect(formatBytes(31 * 1048576)).toBe('31 MB');
    expect(formatBytes(3 * 1073741824)).toBe('3.0 GB');
    expect(formatBytes(NaN)).toBe('0 B');
    expect(formatBytes(2.5 * 1073741824, 'en')).toBe('2.5 GB');
    expect(formatBytes(2.5 * 1073741824, 'de')).toBe('2,5 GB');
    expect(formatBytes(1023 * 1048576, 'de')).toBe('1023 MB');
  });
  it('reads the file list and ignores bad entries', () => {
    const l = parseHeavyList({ files: [{ url: '/ffmpeg/a.wasm', size: 10 }, { url: 'http://x/y', size: 5 }, { url: '//evil.example/x', size: 5 }, { url: '/b', size: -1 }, null, { url: '/c', size: 2 }] });
    expect(l.files.map((f) => f.url)).toEqual(['/ffmpeg/a.wasm', '/c']);
    expect(l.bytes).toBe(12);
    expect(parseHeavyList('nope')).toEqual({ files: [], bytes: 0 });
    expect(parseHeavyList(null)).toEqual({ files: [], bytes: 0 });
  });
  it('blocks on low storage or a data saver, storage first', () => {
    expect(blocker(100, { usage: 0, quota: 1000 })).toBeNull();
    expect(blocker(100, { usage: 900, quota: 1000 })).toBe('storage');
    expect(blocker(100, { usage: 0, quota: 140 })).toBe('storage');
    expect(blocker(100, {}, { saveData: true })).toBe('saver');
    expect(blocker(100, {}, { effectiveType: '2g' })).toBe('saver');
    expect(blocker(100, {}, { effectiveType: '4g' })).toBeNull();
    expect(blocker(100, { usage: 900, quota: 1000 }, { saveData: true })).toBe('storage');
  });
  it('only treats the service worker caches as its own', () => {
    expect(isSwCache('ngsw:/:abc:assets:app:cache')).toBe(true);
    expect(isSwCache('my-other-cache')).toBe(false);
    expect(isEngineCache('ngsw:/:abc:assets:ffmpeg-core:cache')).toBe(true);
    expect(isEngineCache('ngsw:/:abc:assets:ort-wasm:cache')).toBe(true);
    expect(isEngineCache('ngsw:/:abc:assets:jq-wasm:cache')).toBe(false);
    expect(isEngineCache('morph-speech-models-v1')).toBe(false);
  });
});

describe('offlineBlock', () => {
  const nav = { serviceWorker: {} };
  it('names the first reason that stops offline use and installing', () => {
    expect(offlineBlock({ isSecureContext: false, navigator: nav, caches: {} }, false)).toBe('insecure');
    expect(offlineBlock({ isSecureContext: false, navigator: {}, caches: undefined }, true)).toBe('insecure');
    expect(offlineBlock({ isSecureContext: true, navigator: {}, caches: {} }, false)).toBe('browser');
    expect(offlineBlock({ isSecureContext: true, navigator: nav }, false)).toBe('browser');
    expect(offlineBlock({ isSecureContext: true, navigator: nav, caches: {} }, true)).toBe('dev');
    expect(offlineBlock({ isSecureContext: true, navigator: nav, caches: {} }, false)).toBeNull();
  });
});
