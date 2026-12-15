import { describe, expect, it } from 'vitest';
import { AudioError, buildArgs, checkTrim, copyExtOf, copyMimeOf, inputExtOf, isMediaFile, outputName, parseTime } from './audio-format';

describe('parseTime', () => {
  it('reads seconds and clock times', () => {
    expect(parseTime('90')).toBe(90);
    expect(parseTime('1:30')).toBe(90);
    expect(parseTime('1:02:03.5')).toBe(3723.5);
    expect(parseTime('  ')).toBeNull();
    expect(parseTime('1,5')).toBe(1.5);
  });
  it('rejects nonsense', () => {
    for (const bad of ['abc', '-5', '1:2:3:4', '1:', '1e3', '99999999']) expect(() => parseTime(bad)).toThrow(AudioError);
  });
});

describe('trim and args', () => {
  it('requires end after start', () => {
    expect(() => checkTrim(10, 5)).toThrow(AudioError);
    expect(checkTrim(null, 5)).toEqual({ start: null, end: 5 });
  });
  it('builds a trimmed mp3 command', () => {
    expect(buildArgs({ inputExt: 'mp4', to: 'mp3', bitrate: 192, trim: { start: 10, end: 25 }, copy: false })).toEqual(
      ['-i', 'input.mp4', '-vn', '-ss', '10.000', '-t', '15.000', '-c:a', 'libmp3lame', '-b:a', '192k', 'output.mp3'],
    );
  });
  it('uses quality-based Vorbis', () => {
    expect(buildArgs({ inputExt: 'wav', to: 'ogg', bitrate: 320, trim: { start: null, end: null }, copy: false })).toContain('-q:a');
  });
  it('has no bitrate for lossless formats and ignores unsafe extensions', () => {
    expect(buildArgs({ inputExt: '../x', to: 'wav', bitrate: 128, trim: { start: null, end: null }, copy: false })).toEqual(['-i', 'input.bin', '-vn', '-c:a', 'pcm_s16le', 'output.wav']);
  });
});

describe('fast copy', () => {
  const none = { start: null, end: null };
  it('reads the input first, then cuts, and copies the sound', () => {
    expect(buildArgs({ inputExt: 'mp3', to: 'mp3', bitrate: 192, trim: { start: 12.5, end: 47 }, copy: true })).toEqual(
      ['-i', 'input.mp3', '-ss', '12.500', '-t', '34.500', '-vn', '-c:a', 'copy', '-avoid_negative_ts', 'make_zero', 'output.mp3'],
    );
  });
  it('handles only an end, only a start and no trim', () => {
    expect(buildArgs({ inputExt: 'flac', to: 'mp3', bitrate: 192, trim: { start: null, end: 5 }, copy: true })).toEqual(['-i', 'input.flac', '-t', '5.000', '-vn', '-c:a', 'copy', '-avoid_negative_ts', 'make_zero', 'output.flac']);
    expect(buildArgs({ inputExt: 'wav', to: 'mp3', bitrate: 192, trim: { start: 3, end: null }, copy: true })).toEqual(['-i', 'input.wav', '-ss', '3.000', '-vn', '-c:a', 'copy', '-avoid_negative_ts', 'make_zero', 'output.wav']);
    expect(buildArgs({ inputExt: 'wav', to: 'mp3', bitrate: 192, trim: none, copy: true })).toEqual(['-i', 'input.wav', '-vn', '-c:a', 'copy', '-avoid_negative_ts', 'make_zero', 'output.wav']);
  });
  it('puts the sound of a video into an audio file', () => {
    expect(buildArgs({ inputExt: 'mp4', to: 'mp3', bitrate: 192, trim: none, copy: true }).at(-1)).toBe('output.m4a');
    expect(buildArgs({ inputExt: 'webm', to: 'mp3', bitrate: 192, trim: none, copy: true }).at(-1)).toBe('output.ogg');
  });
  it('refuses kinds that cannot be copied', () => {
    expect(copyExtOf('wma')).toBeNull();
    expect(copyExtOf('constructor')).toBeNull();
    expect(() => buildArgs({ inputExt: 'wma', to: 'mp3', bitrate: 192, trim: none, copy: true })).toThrow(AudioError);
    expect(copyMimeOf('m4a')).toBe('audio/mp4');
  });
});

describe('files', () => {
  it('recognises media and names output', () => {
    expect(isMediaFile('audio/mpeg')).toBe(true);
    expect(isMediaFile('', 'clip.MOV')).toBe(true);
    expect(isMediaFile('image/png', 'a.png')).toBe(false);
    expect(isMediaFile('application/ogg', 'a.ogg')).toBe(true);
    expect(isMediaFile('application/pdf', 'a.pdf')).toBe(false);
    expect(inputExtOf('a.b.FLAC')).toBe('flac');
    expect(outputName('song.final.wav', 'mp3')).toBe('song.final.mp3');
  });
});
