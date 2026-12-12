import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { StatsService } from '../../../core/stats/stats.service';
import { IMAGE_RUNNER } from '../infrastructure/image-runner';
import { ImageToolService } from './image-tool.service';

describe('ImageToolService', () => {
  function setup() {
    const record = vi.fn().mockResolvedValue(undefined);
    const run = vi.fn().mockResolvedValue({ blob: new Blob(['x']) });
    TestBed.configureTestingModule({
      providers: [
        ImageToolService,
        { provide: StatsService, useValue: { record } },
        { provide: IMAGE_RUNNER, useValue: { run } },
      ],
    });
    return { service: TestBed.inject(ImageToolService), record };
  }

  it('counts quality re-encodes of the same source once', async () => {
    const { service, record } = setup();
    const file = new Blob(['abc']);
    await service.convert(file, 'png', 'jpeg', 0.9);
    await service.convert(file, 'png', 'jpeg', 0.5);
    expect(record).toHaveBeenCalledTimes(1);
  });

  it('counts a different source separately', async () => {
    const { service, record } = setup();
    await service.convert(new Blob(['a']), 'png', 'jpeg', 0.9);
    await service.convert(new Blob(['b']), 'png', 'jpeg', 0.9);
    expect(record).toHaveBeenCalledTimes(2);
  });
});
