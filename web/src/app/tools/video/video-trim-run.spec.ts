import { FFmpeg } from '@ffmpeg/ffmpeg';
import { describe, expect, it, vi } from 'vitest';
import { TrimEngine, runTrim } from './video-trim-run';
import { PROBE_FILE, TrimJob } from './video-trim';

interface Fake { codes?: number[]; log?: string[]; probe?: string; data?: Uint8Array | string; time?: number; throws?: unknown }
const INPUT = ['  Duration: 00:00:20.00, start: 0', '  Stream #0:0: Video: h264', '  Stream #0:1: Audio: aac'];

function engine(f: Fake = {}) {
  const on: Record<string, ((e: never) => void)[]> = { log: [], progress: [] };
  const codes = [...(f.codes ?? [0])];
  const exec = vi.fn(async (_args: string[]) => {
    if (f.throws !== undefined) throw f.throws;
    for (const message of f.log ?? INPUT) on['log'].forEach((cb) => cb({ type: 'stderr', message } as never));
    if (f.time !== undefined) on['progress'].forEach((cb) => cb({ progress: -5, time: f.time } as never));
    return codes.shift() ?? 0;
  });
  const mount = vi.fn(async () => true);
  const e = {
    on: (name: string, cb: (e: never) => void) => void on[name].push(cb),
    createDir: vi.fn(async () => true), mount, exec,
    ffprobe: vi.fn(async () => 0),
    readFile: vi.fn(async (p: string) => (p === PROBE_FILE ? (f.probe ?? 'stream,video\nformat,7.2\n') : (f.data ?? new Uint8Array([1, 2, 3])))),
  };
  return { e: e as unknown as TrimEngine & Pick<FFmpeg, never>, exec, mount };
}
const job = (p: Partial<TrimJob> = {}): TrimJob => ({ blob: new Blob(['x']), inputExt: 'mp4', trim: { start: 7.4, end: 12 }, exact: false, coreBaseUrl: '/ffmpeg/', ...p });
const kind = (p: Promise<unknown>) => p.then(() => 'ok', (e: { kind?: string }) => e.kind);

describe('runTrim', () => {
  it('mounts the file under a fixed name and tells how much longer the result is', async () => {
    const { e, mount } = engine();
    const blob = new File(['x'], 'My secret holiday.mp4');
    const r = await runTrim(e, job({ blob }), () => undefined);
    expect(mount).toHaveBeenCalledWith('WORKERFS', { blobs: [{ name: 'input.mp4', data: blob }] }, '/in');
    expect(r.blob.type).toBe('video/mp4');
    expect(r.blob.size).toBe(3);
    expect(r.seconds).toBe(7.2);
    expect(r.extraSeconds).toBeCloseTo(2.6);
  });
  it('does not guess how much longer the result is when the file has no stored length', async () => {
    const log = ['  Duration: N/A, start: 0.000000, bitrate: N/A', INPUT[1], INPUT[2]];
    // The end is past the end of the recording, so the result is shorter than asked for although it starts early.
    expect((await runTrim(engine({ log }).e, job({ inputExt: 'webm', trim: { start: 2, end: 99 } }), () => undefined)).extraSeconds).toBeNull();
    expect((await runTrim(engine({ log }).e, job({ inputExt: 'webm', trim: { start: 2, end: null } }), () => undefined)).extraSeconds).toBeNull();
    expect((await runTrim(engine({ log }).e, job({ inputExt: 'webm', trim: { start: 2, end: 99 }, exact: true }), () => undefined)).extraSeconds).toBe(0);
  });
  it('never reports an exact cut as longer', async () => {
    expect((await runTrim(engine().e, job({ exact: true }), () => undefined)).extraSeconds).toBe(0);
  });
  it('measures progress against the chosen part', async () => {
    const seen: number[] = [];
    await runTrim(engine({ time: 2_300_000 }).e, job(), (p) => seen.push(p));
    expect(seen[0]).toBeCloseTo(0.5);
  });
  it('tries again with one sound track when a second one is in the way', async () => {
    const { e, exec } = engine({ codes: [1, 0], log: [...INPUT, '  Stream #0:2: Audio: none (apac)'] });
    await runTrim(e, job({ exact: true }), () => undefined);
    expect(exec).toHaveBeenCalledTimes(2);
    expect(exec.mock.calls[1][0]).toContain('0:a:0?');
  });
  it('says what went wrong', async () => {
    expect(await kind(runTrim(engine({ codes: [1] }).e, job(), () => undefined))).toBe('quick_failed');
    expect(await kind(runTrim(engine({ codes: [1] }).e, job({ exact: true }), () => undefined))).toBe('exact_failed');
    expect(await kind(runTrim(engine({ codes: [1] }).e, job({ exact: true, inputExt: 'avi' }), () => undefined))).toBe('trim_failed');
    expect(await kind(runTrim(engine({ codes: [1] }).e, job({ trim: { start: 30, end: null } }), () => undefined))).toBe('trim_outside');
    expect(await kind(runTrim(engine({ codes: [1], log: [INPUT[0], INPUT[2]] }).e, job(), () => undefined))).toBe('no_video');
    expect(await kind(runTrim(engine({ codes: [1], log: ['/in/input.mp4: Invalid data found when processing input'] }).e, job(), () => undefined))).toBe('trim_failed');
    expect(await kind(runTrim(engine({ probe: 'format,3\n' }).e, job(), () => undefined))).toBe('quick_failed');
    expect(await kind(runTrim(engine({ data: new Uint8Array(0) }).e, job(), () => undefined))).toBe('quick_failed');
    expect(await kind(runTrim(engine({ throws: 'RuntimeError: memory access out of bounds' }).e, job(), () => undefined))).toBe('trim_failed');
  });
  it('refuses a result that reached the size limit instead of giving a cut-off file', async () => {
    const big = new Uint8Array(1);
    Object.defineProperty(big, 'length', { value: 600 * 1024 * 1024 });
    expect(await kind(runTrim(engine({ data: big }).e, job(), () => undefined))).toBe('too_large');
  });
});
