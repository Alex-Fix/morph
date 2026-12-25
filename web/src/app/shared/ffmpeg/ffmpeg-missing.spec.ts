import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OfflineService } from '../../core/offline/offline.service';
import { ffmpegBaseUrl } from './ffmpeg-assets';
import { ffmpegMissing } from './ffmpeg-missing';

const ALL = ['worker-2/worker.js', 'ffmpeg-core.js', 'ffmpeg-core.wasm'];

function setup(isOnline: boolean, saved: string[]) {
  const online = signal(isOnline);
  vi.stubGlobal('caches', { match: vi.fn(async (url: string) => (saved.some((f) => url === ffmpegBaseUrl() + f) ? new Response('x') : undefined)) });
  TestBed.configureTestingModule({ providers: [{ provide: OfflineService, useValue: { online } }] });
  const missing = TestBed.runInInjectionContext(() => ffmpegMissing());
  const settle = async () => { TestBed.tick(); await new Promise((r) => setTimeout(r)); };
  return { online, missing, settle };
}

describe('ffmpegMissing', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is true offline until every engine file is saved, and false again online', async () => {
    const s = setup(false, ALL.slice(0, 2));
    await s.settle();
    expect(s.missing()).toBe(true);
    s.online.set(true);
    await s.settle();
    expect(s.missing()).toBe(false);
  });
  it('is false offline when ffmpeg is saved, whatever other engines are not', async () => {
    const s = setup(false, ALL);
    await s.settle();
    expect(s.missing()).toBe(false);
  });
});
