import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OfflineService } from './offline.service';

const LIST = { files: [{ url: '/ffmpeg/a.wasm', size: 100 }, { url: '/ffmpeg/b.js', size: 50 }], bytes: 150 };

function body(n: number) {
  let sent = false;
  return { getReader: () => ({ read: async () => (sent ? { done: true, value: undefined } : ((sent = true), { done: false, value: new Uint8Array(n) })) }) };
}

function setup(opts: { controlled?: boolean; cached?: string[]; fetchOk?: boolean; estimate?: { usage: number; quota: number }; online?: boolean } = {}) {
  const cached = new Set(opts.cached ?? []);
  const deleted: string[] = [];
  const fetchMock = vi.fn(async (url: string) => {
    if (url === '/offline.json') return { ok: true, json: async () => LIST };
    if (opts.fetchOk === false) return { ok: false, body: null };
    cached.add(url);
    return { ok: true, body: body(url.endsWith('wasm') ? 100 : 50) };
  });
  const regs = [{ unregister: vi.fn().mockResolvedValue(true) }];
  const win = {
    navigator: {
      onLine: opts.online ?? true,
      serviceWorker: { controller: opts.controlled === false ? null : {}, addEventListener: vi.fn(), getRegistrations: async () => regs },
      storage: { estimate: async () => opts.estimate ?? { usage: 0, quota: 10_000 } },
    },
    caches: { match: async (u: string) => (cached.has(u) ? {} : undefined), keys: async () => ['ngsw:/:x:assets:app:cache', 'other'], delete: async (n: string) => (deleted.push(n), true) },
    fetch: fetchMock,
    addEventListener: vi.fn(),
  };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ providers: [{ provide: DOCUMENT, useValue: { defaultView: win } }] });
  return { svc: TestBed.inject(OfflineService), win, deleted, regs, fetchMock };
}

describe('OfflineService', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('knows which heavy files are stored', async () => {
    const { svc } = setup({ cached: ['/ffmpeg/a.wasm'] });
    await svc.refresh();
    expect(svc.heavyBytes()).toBe(150);
    expect(svc.heavyCached()).toBe(false);
    const all = setup({ cached: ['/ffmpeg/a.wasm', '/ffmpeg/b.js'] });
    await all.svc.refresh();
    expect(all.svc.heavyCached()).toBe(true);
    expect(all.svc.state()).toBe('done');
  });
  it('downloads every file and reports progress', async () => {
    const { svc, fetchMock } = setup();
    await svc.makeAvailable();
    expect(fetchMock).toHaveBeenCalledWith('/ffmpeg/a.wasm');
    expect(svc.state()).toBe('done');
    expect(svc.done()).toBe(2);
    expect(svc.bytes()).toBe(150);
    expect(svc.percent()).toBe(100);
  });
  it('asks the person to reload when no service worker controls the page', async () => {
    const { svc } = setup({ controlled: false });
    await svc.makeAvailable();
    expect(svc.state()).toBe('error');
    expect(svc.message()).toMatch(/reload/i);
  });
  it('fails when offline, and refuses when there is not enough room', async () => {
    const off = setup({ online: false, fetchOk: false });
    await off.svc.makeAvailable();
    expect(off.svc.state()).toBe('error');
    const full = setup({ estimate: { usage: 9_900, quota: 10_000 } });
    await full.svc.makeAvailable();
    expect(full.svc.message()).toMatch(/not enough free storage/);
    expect(full.svc.state()).toBe('error');
  });
  it('fails cleanly when a file cannot be fetched', async () => {
    const { svc } = setup({ fetchOk: false });
    await svc.makeAvailable();
    expect(svc.state()).toBe('error');
    expect(svc.message()).toMatch(/stopped/);
  });
  it('removes the service worker caches and the saved speech models, and unregisters it', async () => {
    const { svc, deleted, regs } = setup();
    await svc.clear();
    expect(deleted).toContain('ngsw:/:x:assets:app:cache');
    expect(deleted).toContain('morph-speech-models-v2');
    expect(deleted).toContain('morph-bgremove-model-v1');
    expect(deleted).toContain('morph-notes-model-v1');
    expect(deleted).toContain('morph-piano-models-v1');
    expect(deleted).toContain('morph-piano-samples-v1');
    expect(deleted.filter((n) => !n.startsWith('ngsw:') && n !== 'morph-speech-models-v2' && n !== 'morph-bgremove-model-v1'  && n !== 'morph-notes-model-v1' && n !== 'morph-piano-models-v1' && n !== 'morph-piano-samples-v1' && !n.startsWith('morph-speech-models-v1'))).toEqual([]);
    expect(regs[0].unregister).toHaveBeenCalled();
    expect(svc.controlled()).toBe(false);
  });
  it('ignores a second click while a download runs', async () => {
    const { svc, fetchMock } = setup();
    const first = svc.makeAvailable();
    const second = svc.makeAvailable();
    await Promise.all([first, second]);
    expect(fetchMock.mock.calls.filter((c) => c[0] !== '/offline.json').length).toBe(2);
    expect(svc.state()).toBe('done');
  });
  it('removes only the engine cache when asked', async () => {
    const { svc, deleted, regs } = setup();
    await svc.clear('engine');
    expect(deleted).toEqual([]);
    expect(regs[0].unregister).not.toHaveBeenCalled();
  });
});
