import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SPEECH_MODELS } from '../../core/speech/speech-models';
import { StatsService } from '../../core/stats/stats.service';
import { ToolAbortedError, ToolError } from '../../core/tool-runner/tool-runner';
import { WHISPER_RATE } from './stt-audio';
import { STT_DECODE, SttToolService, TranscribeOptions, TranscribeRequest } from './stt-tool.service';
import { STT_RUNNER } from './stt-runner';

const decode = vi.fn();

const tone = (seconds: number) => Float32Array.from({ length: seconds * WHISPER_RATE }, (_, i) => 0.2 * Math.sin(i / 7));
const opts = (signal = new AbortController().signal): TranscribeOptions => ({ signal, onStage: vi.fn(), onEvent: vi.fn(), onProgress: vi.fn() });

describe('SttToolService', () => {
  const runner = { run: vi.fn(), dispose: vi.fn() };
  const stats = { record: vi.fn(async () => undefined) };
  let svc: SttToolService;
  const req = (): TranscribeRequest => ({ file: new File([new Uint8Array(1234)], 'My Secret Interview.MP3'), model: SPEECH_MODELS[0], language: 'pl', task: 'transcribe', start: 3, end: 9 });

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({ providers: [SttToolService, { provide: STT_DECODE, useValue: decode }, { provide: STT_RUNNER, useValue: runner }, { provide: StatsService, useValue: stats }] });
    svc = TestBed.inject(SttToolService);
  });

  it('reports only tool, converter, extension and size, and releases the worker', async () => {
    decode.mockResolvedValue(tone(5));
    runner.run.mockResolvedValue({ text: 'secret words', chunks: [] });
    const out = await svc.transcribe(req(), opts());
    expect(out.seconds).toBe(5);
    expect(out.silent).toEqual([false, false, false, false, false]);
    expect(stats.record).toHaveBeenCalledTimes(1);
    const sent = stats.record.mock.calls[0] as unknown as [Record<string, unknown>];
    expect(sent[0]).toEqual({ tool: 'audio', converter: 'transcribe-tiny', inputExt: 'mp3', outputExt: 'txt', sizeBytes: 1234 });
    const text = JSON.stringify(sent);
    for (const leak of ['Secret', 'Interview', 'secret words', '"pl"', 'polish']) expect(text).not.toContain(leak);
    expect(runner.dispose).toHaveBeenCalledTimes(1);
  });

  it('hands the sound over by moving it and sends only addresses on this site', async () => {
    decode.mockResolvedValue(tone(2));
    runner.run.mockResolvedValue({ text: 'x', chunks: [] });
    await svc.transcribe(req(), opts());
    const [job, options] = runner.run.mock.calls[0] as [Record<string, unknown> & { samples: Float32Array }, { transfer: ArrayBuffer[] }];
    expect(options.transfer).toEqual([job.samples.buffer]);
    for (const k of ['modelsPath', 'ortMjs', 'ortWasm']) expect(job[k]).toMatch(/^\//);
    expect(job['folder']).toBe(SPEECH_MODELS[0].folder);
  });

  it('does not start the model for pure silence', async () => {
    decode.mockResolvedValue(new Float32Array(4 * WHISPER_RATE));
    const out = await svc.transcribe(req(), opts());
    expect(runner.run).not.toHaveBeenCalled();
    expect(out).toMatchObject({ text: '', chunks: [], seconds: 4 });
    expect(out.silent.every(Boolean)).toBe(true);
    expect(runner.dispose).toHaveBeenCalledTimes(1);
  });

  it('records a failure with its error and still releases the worker', async () => {
    decode.mockResolvedValue(tone(2));
    runner.run.mockRejectedValue(new ToolError('Speech to text failed.', 'oom'));
    await expect(svc.transcribe(req(), opts())).rejects.toBeInstanceOf(ToolError);
    expect((stats.record.mock.calls[0] as unknown as [{ error: ToolError }])[0].error.kind).toBe('oom');
    expect(runner.dispose).toHaveBeenCalledTimes(1);
  });

  it('is silent in the statistics when cancelled, in any phase, and releases the worker', async () => {
    decode.mockRejectedValue(new ToolAbortedError());
    await expect(svc.transcribe(req(), opts())).rejects.toBeInstanceOf(ToolAbortedError);
    decode.mockResolvedValue(tone(2));
    runner.run.mockRejectedValue(new ToolAbortedError());
    await expect(svc.transcribe(req(), opts())).rejects.toBeInstanceOf(ToolAbortedError);
    const ctrl = new AbortController();
    decode.mockImplementation(async () => { ctrl.abort(); return tone(2); });
    await expect(svc.transcribe(req(), opts(ctrl.signal))).rejects.toBeInstanceOf(ToolAbortedError);
    expect(stats.record).not.toHaveBeenCalled();
    expect(runner.dispose).toHaveBeenCalledTimes(3);
  });

  it('passes the cancel signal on to the decoder and shows the stages', async () => {
    decode.mockResolvedValue(tone(2));
    runner.run.mockImplementation(async (_j: unknown, o: { onEvent: (e: unknown) => void }) => { o.onEvent({ type: 'stage', stage: 'running', total: 1, seconds: 2 }); return { text: 'x', chunks: [] }; });
    const o = opts();
    await svc.transcribe(req(), o);
    expect(decode.mock.calls[0][3]).toBe(o.signal);
    expect(o.onStage).toHaveBeenNthCalledWith(1, 'reading');
    expect(o.onStage).toHaveBeenNthCalledWith(2, 'running');
  });
});
