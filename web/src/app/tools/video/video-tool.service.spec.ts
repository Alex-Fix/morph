import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StatsService } from '../../core/stats/stats.service';
import { ToolAbortedError, ToolError } from '../../core/tool-runner/tool-runner';
import { VideoToolService } from './video-tool.service';
import { TRIM_RUNNER } from './video-runner';

const runner = { run: vi.fn() };
const stats = { record: vi.fn(async () => undefined) };
const file = () => new File([new Uint8Array(1234)], 'My Secret Party.MOV', { type: 'video/quicktime' });

describe('trimming and stats', () => {
  let svc: VideoToolService;
  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({ providers: [VideoToolService, { provide: TRIM_RUNNER, useValue: runner }, { provide: StatsService, useValue: stats }] });
    svc = TestBed.inject(VideoToolService);
  });
  it('reports the kind of cut, never the times, the length or the name', async () => {
    runner.run.mockResolvedValue({ blob: new Blob(['x']), seconds: 77.7, extraSeconds: 3.3 });
    await svc.trim(file(), { start: 61.5, end: 99.5 }, false);
    await svc.trim(file(), { start: 61.5, end: 99.5 }, true);
    const sent = stats.record.mock.calls as unknown as [Record<string, unknown>][];
    expect(sent[0][0]).toEqual({ tool: 'video', converter: 'trim-copy', inputExt: 'mov', outputExt: 'mov', sizeBytes: 1234 });
    expect(sent[1][0]).toEqual({ tool: 'video', converter: 'trim-exact', inputExt: 'mov', outputExt: 'mp4', sizeBytes: 1234 });
    for (const leak of ['Secret', '61', '99', '77', '3.3']) expect(JSON.stringify(sent)).not.toContain(leak);
    expect(runner.run.mock.calls[0][0].coreBaseUrl).toContain(location.origin);
  });
  it('reports a failure but not a cancel', async () => {
    runner.run.mockRejectedValueOnce(new ToolError('x', 'quick_failed'));
    await expect(svc.trim(file(), { start: 1, end: 2 }, false)).rejects.toThrow('x');
    expect(stats.record).toHaveBeenCalledTimes(1);
    runner.run.mockRejectedValueOnce(new ToolAbortedError());
    await expect(svc.trim(file(), { start: 1, end: 2 }, false)).rejects.toThrow();
    expect(stats.record).toHaveBeenCalledTimes(1);
  });
});
