import { describe, expect, it } from 'vitest';
import { checkTrim } from '../../shared/media/media-time';
import { InputLog, MAX_RESULT_BYTES, TRIM_DIR, buildProbeArgs, buildTrimArgs, canQuickCut, chosenSeconds, hereAsEnd, hereAsStart, isGif, readProbe, trimInputExt, trimMime, trimOutputExt, trimmedName } from './video-trim';

const quick = (inputExt: string, start: number | null, end: number | null) => buildTrimArgs({ inputExt, trim: { start, end }, exact: false });
const exact = (inputExt: string, start: number | null, end: number | null) => buildTrimArgs({ inputExt, trim: { start, end }, exact: true });
const after = (args: string[], flag: string) => args[args.indexOf(flag) + 1];

describe('kinds of video', () => {
  it('reads the kind from the name, or from the type when the name has none', () => {
    expect(trimInputExt('Holiday.MOV', 'video/quicktime')).toBe('mov');
    expect(trimInputExt('shared file', 'video/mp4')).toBe('mp4');
    expect(trimInputExt('shared file', 'video/x-unknown')).toBe('unknown');
    expect(trimInputExt('clip.avi', 'video/mp4')).toBe('avi');
    expect(trimInputExt('x', 'constructor')).toBe('unknown');
  });
  it('keeps the kind for a quick cut; an exact cut gives MP4, or WebM for WebM', () => {
    for (const e of ['mp4', 'm4v', 'mov', 'webm', 'mkv']) expect(trimOutputExt(e, false)).toBe(e);
    expect(['mp4', 'm4v', 'mov', 'webm', 'mkv', 'avi'].map((e) => trimOutputExt(e, true))).toEqual(['mp4', 'mp4', 'mp4', 'webm', 'mp4', 'mp4']);
    expect(canQuickCut('avi')).toBe(false);
    expect(canQuickCut('toString')).toBe(false);
    expect(trimMime('mov')).toBe('video/quicktime');
  });
  it('knows a GIF', () => {
    expect(isGif('a.gif', '')).toBe(true);
    expect(isGif('a', 'image/gif')).toBe(true);
    expect(isGif('a.mp4', 'video/mp4')).toBe(false);
  });
  it('names the result after the input', () => {
    expect(trimmedName('Holiday.final.mov', 'mov')).toBe('Holiday.final-trimmed.mov');
    expect(trimmedName('', 'mp4')).toBe('video-trimmed.mp4');
  });
});

describe('quick cut arguments', () => {
  it('copies the data and brings frames from before the start into view', () => {
    expect(quick('mp4', 7.4, 12)).toEqual([
      '-ss', '7.400', '-t', '4.600', '-i', '/in/input.mp4', '-map', '0:V:0', '-map', '0:a?', '-c', 'copy', '-avoid_negative_ts', 'make_zero',
      '-map_metadata', '-1', '-map_chapters', '-1', '-movflags', '+faststart', '-fs', String(MAX_RESULT_BYTES), '-f', 'mp4', 'output.mp4',
    ]);
  });
  it.each(['mp4', 'm4v', 'mov', 'webm', 'mkv'])('%s: never hides frames and always drops the details', (e) => {
    const a = quick(e, 3, null);
    expect(after(a, '-avoid_negative_ts')).toBe('make_zero');
    expect(after(a, '-map_metadata')).toBe('-1');
    expect(after(a, '-map_chapters')).toBe('-1');
    expect(a).not.toContain('-t');
    expect(a.at(-1)).toBe(`output.${e}`);
  });
  it('writes M4V as a real MP4 and MKV as Matroska', () => {
    expect(after(quick('m4v', 1, 2), '-f')).toBe('mp4');
    expect(after(quick('mkv', 1, 2), '-f')).toBe('matroska');
    expect(quick('mkv', 1, 2)).not.toContain('-movflags');
  });
});

describe('exact cut arguments', () => {
  it('encodes MP4 with H.264 and AAC, WebM with VP8 and Vorbis', () => {
    const mp4 = exact('mov', 1, 3);
    expect([after(mp4, '-c:v'), after(mp4, '-c:a'), after(mp4, '-map_metadata')]).toEqual(['libx264', 'aac', '-1']);
    expect(mp4).not.toContain('copy');
    expect(after(mp4, '-a53cc')).toBe('0');
    const webm = exact('webm', 1, 3);
    expect([after(webm, '-c:v'), after(webm, '-c:a'), after(webm, '-f')]).toEqual(['libvpx', 'libvorbis', 'webm']);
  });
  it('can leave out sound tracks after the first', () => {
    expect(buildTrimArgs({ inputExt: 'mov', trim: { start: 1, end: 2 }, exact: true }, true)).toContain('0:a:0?');
  });
});

describe('times', () => {
  it('leaves out what is not set, also for a start of 0', () => {
    expect(quick('mp4', 0, 5).slice(0, 2)).toEqual(['-t', '5.000']);
    expect(quick('mp4', null, null)[0]).toBe('-i');
    expect(quick('mp4', 10, 10.1).slice(0, 4)).toEqual(['-ss', '10.000', '-t', '0.100']);
  });
  it('refuses an end that is not after the start', () => {
    expect(() => checkTrim(5, 5)).toThrow();
    expect(() => checkTrim(5, 3)).toThrow();
  });
  it('measures the chosen part inside the file', () => {
    expect(chosenSeconds({ start: 5, end: null }, 20)).toBe(15);
    expect(chosenSeconds({ start: 5, end: 99 }, 20)).toBe(15);
    expect(chosenSeconds({ start: null, end: 4 }, null)).toBe(4);
    expect(chosenSeconds({ start: 1, end: null }, null)).toBeNull();
  });
  it('rounds the position of the player into the part, never out of it', () => {
    expect([hereAsStart(7.41), hereAsStart(7.4), hereAsStart(0)]).toEqual([7.5, 7.4, 0]);
    expect([hereAsEnd(7.49), hereAsEnd(7.4)]).toEqual([7.4, 7.4]);
  });
});

describe('what reaches ffmpeg', () => {
  it('is never text from a file name', () => {
    for (const e of ['../x', 'a b', '-y', 'x;y', 'toolongext']) {
      expect(exact(e, 1, 2)).toContain(`${TRIM_DIR}/input.bin`);
      expect(exact(e, 1, 2).join(' ')).not.toContain(e);
    }
  });
});

describe('reading ffmpeg', () => {
  it('reads the length and tracks of the input only', () => {
    const log = new InputLog();
    for (const l of [
      "Input #0, mov,mp4,m4a,3gp,3g2,mj2, from '/in/input.mov':", '  Duration: 00:01:20.50, start: 0.000000, bitrate: 80 kb/s',
      '  Stream #0:0[0x1](und): Video: h264 (High)', '  Stream #0:1[0x2](und): Audio: aac (LC)', '  Stream #0:2[0x3](und): Audio: none (apac / 0x63617061)',
      "Output #0, mov, to 'output.mov':", '  Duration: 00:00:01.00', '  Stream #0:1: Audio: aac',
    ]) log.read(l);
    expect([log.duration, log.hasVideo, log.soundTracks]).toEqual([80.5, true, 2]);
  });
  it('does not take a cover picture for a video', () => {
    const log = new InputLog();
    log.read('  Stream #0:1: Video: mjpeg (Baseline), yuvj420p, 300x300 (attached pic)');
    expect(log.hasVideo).toBe(false);
  });
  it('reads the probe of the result', () => {
    expect(readProbe('stream,video\nformat,7.181000\n')).toEqual({ hasVideo: true, seconds: 7.181 });
    expect(readProbe('format,N/A\n')).toEqual({ hasVideo: false, seconds: null });
    expect(buildProbeArgs('output.mp4')).toContain('output.mp4');
  });
});
