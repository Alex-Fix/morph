import { TestBed } from '@angular/core/testing';
import { DOCUMENT } from '@angular/common';
import { describe, expect, it } from 'vitest';
import { BgModelService } from './bg-model.service';
import { BG_MODEL, bgModelUrl } from './bg-model';

function fakeWindow(urls: string[]) {
  const store = new Map<string, Response>(urls.map((u) => [new URL(u, 'http://x.test/').href, new Response('x', { headers: { 'content-length': String(BG_MODEL.bytes) } })]));
  const cache = {
    keys: async () => [...store.keys()].map((u) => ({ url: u })),
    delete: async (r: { url: string } | string) => store.delete(typeof r === 'string' ? new URL(r, 'http://x.test/').href : r.url),
    match: async (u: string) => store.get(new URL(u, 'http://x.test/').href),
  };
  return { win: { caches: { open: async () => cache }, WebAssembly: {}, location: { href: 'http://x.test/bgremove' } }, store };
}

describe('BgModelService cache', () => {
  it('refresh() deletes cached files that are not the current model and keeps the current one', async () => {
    const { win, store } = fakeWindow([bgModelUrl(), '/models/u2netp-0000000/onnx/model.onnx']);
    TestBed.configureTestingModule({ providers: [BgModelService, { provide: DOCUMENT, useValue: { defaultView: win } }] });
    const svc = TestBed.inject(BgModelService);
    await svc.refresh();
    expect([...store.keys()]).toEqual(['http://x.test' + bgModelUrl()]);
    expect(svc.status()).toBe('ready');
  });
});
