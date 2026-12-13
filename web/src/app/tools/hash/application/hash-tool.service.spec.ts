import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StatsService } from '../../../core/stats/stats.service';
import { ToolError } from '../../../core/tool-runner/tool-runner';
import { HashToolService } from './hash-tool.service';

describe('HashToolService', () => {
  afterEach(() => vi.unstubAllGlobals());

  function service() {
    TestBed.configureTestingModule({
      providers: [HashToolService, { provide: StatsService, useValue: { record: vi.fn() } }],
    });
    return TestBed.inject(HashToolService);
  }

  it('hashes with every algorithm', async () => {
    const out = await service().hashAll(new TextEncoder().encode('abc'));
    expect(out['SHA-256']).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('explains that https is needed when WebCrypto is unavailable', async () => {
    const s = service();
    vi.stubGlobal('crypto', {});
    await expect(s.hashAll(new Uint8Array([1]))).rejects.toThrow(ToolError);
    await expect(s.hashAll(new Uint8Array([1]))).rejects.toThrow(/secure connection/);
  });
});
