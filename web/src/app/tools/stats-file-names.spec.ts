import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SPEECH_MODELS } from '../core/speech/speech-models';
import { StatsService } from '../core/stats/stats.service';
import { ARCHIVE_RUNNER } from './archive/archive-runner';
import { ArchivePage } from './archive/archive-page';
import { AUDIO_RUNNER } from './audio/audio-runner';
import { AudioToolService } from './audio/audio-tool.service';
import { STT_RUNNER } from './audio/stt-runner';
import { STT_DECODE, SttToolService } from './audio/stt-tool.service';
import { HashPage } from './hash/hash-page';
import { ImgeditPage } from './imgedit/imgedit-page';
import { PhotoPage } from './photo/photo-page';
import { SHEET_RUNNER } from './sheet/sheet-runner';
import { SheetPage } from './sheet/sheet-page';
import { SQLITE_RUNNER } from './sqlite/sqlite-runner';
import { SqlitePage } from './sqlite/sqlite-page';
import { TRIM_RUNNER, VIDEO_RUNNER } from './video/video-runner';
import { VideoToolService } from './video/video-tool.service';

/** What tools hand to the statistics when the end of the file name is a surname, not an extension (#264). */
const NAME = 'Mr.Smith';
const record = vi.fn(async (_: { inputExt: string; converter: string }) => undefined);
const run = vi.fn();
const file = (type = '') => new File(['abc'], NAME, { type });
const reported = () => record.mock.calls.map(([r]) => [r.converter, r.inputExt]);

beforeEach(() => {
  record.mockClear();
  run.mockReset().mockRejectedValue(new Error('no'));
  vi.stubGlobal('createImageBitmap', async () => ({ width: 4, height: 3, close: () => undefined }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(new Proxy({}, { get: () => () => undefined, set: () => true }) as any);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done, type) => done(new Blob(['x'], { type })));
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
  vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
  const runner = { useValue: { run, dispose: () => undefined } };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]), VideoToolService, AudioToolService, SttToolService,
      { provide: StatsService, useValue: { record } },
      { provide: STT_DECODE, useValue: async () => new Float32Array(16000) },
      ...[VIDEO_RUNNER, TRIM_RUNNER, AUDIO_RUNNER, STT_RUNNER, ARCHIVE_RUNNER, SHEET_RUNNER, SQLITE_RUNNER].map((provide) => ({ provide, ...runner })),
    ],
  });
});
afterEach(() => {
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('statistics never carry the end of a file name', () => {
  it('video: convert and trim, while ffmpeg still gets the original kind', async () => {
    const svc = TestBed.inject(VideoToolService);
    await svc.convert(file('video/mp4'), 'mp4').catch(() => undefined);
    await svc.trim(file('video/mp4'), { start: 1, end: 2 }, true).catch(() => undefined);
    expect(reported()).toEqual([['unknown-to-mp4', 'unknown'], ['trim-exact', 'unknown']]);
    expect(run.mock.calls[0][0].inputExt).toBe('smith');
  });

  it('audio: convert and speech to text', async () => {
    await TestBed.inject(AudioToolService).convert(file('audio/mpeg'), 'mp3', 192, { start: null, end: null }, false).catch(() => undefined);
    await TestBed.inject(SttToolService).transcribe(
      { file: file('audio/mpeg'), model: SPEECH_MODELS[0], language: 'en', task: 'transcribe', start: 0, end: 1 },
      { signal: new AbortController().signal, onStage: () => undefined, onEvent: () => undefined, onProgress: () => undefined },
    ).catch(() => undefined);
    expect(reported()).toEqual([['unknown-to-mp3', 'unknown'], [`transcribe-${SPEECH_MODELS[0].id}`, 'unknown']]);
  });

  it('images: resize, PDF and the editor', async () => {
    const photo = TestBed.createComponent(PhotoPage).componentInstance as any;
    photo.files.set([file('image/png')]);
    await photo.run();
    photo.setMode('pdf');
    photo.files.set([file('image/png')]);
    photo.makePdf = async () => ({ url: 'blob:x' });
    await photo.run();
    const edit = TestBed.createComponent(ImgeditPage);
    (edit.componentInstance as any).onFiles([file('image/png')]);
    await vi.waitFor(() => expect(record).toHaveBeenCalledTimes(3), 4000);
    expect(record.mock.calls.map(([r]) => r.inputExt)).toEqual(['img', 'img', 'img']);
  });

  it('archive, spreadsheet, SQLite and hash', async () => {
    await (TestBed.createComponent(ArchivePage).componentInstance as any).open(file());
    await (TestBed.createComponent(SheetPage).componentInstance as any).run({ op: 'open' }, 'open', file());
    await (TestBed.createComponent(SqlitePage).componentInstance as any).openFile(file());
    vi.stubGlobal('navigator', { language: 'en', clipboard: { writeText: async () => undefined } });
    const hash = TestBed.createComponent(HashPage).componentInstance as any;
    hash.file.set(file());
    await hash.copy('SHA-256', 'x');
    expect(record.mock.calls.map(([r]) => r.inputExt)).toEqual(['other', 'other', 'other', 'other']);
  });
});
