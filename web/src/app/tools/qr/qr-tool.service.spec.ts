import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { StatsService } from '../../core/stats/stats.service';
import { QrToolService } from './qr-tool.service';

describe('QrToolService', () => {
  it('reports a size band, never the exact length of the text', () => {
    const record = vi.fn(() => Promise.resolve());
    TestBed.configureTestingModule({ providers: [QrToolService, { provide: StatsService, useValue: { record } }] });
    TestBed.inject(QrToolService).recordSave('png', 1234);
    expect(record).toHaveBeenCalledWith({ tool: 'qr', converter: 'text-to-png', inputExt: 'txt', outputExt: 'png', sizeBytes: 1024 });
  });
});
