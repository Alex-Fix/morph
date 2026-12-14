import { describe, expect, it } from 'vitest';
import { buildArgs, converterId, formatBytes, inputExtOf, inputFileName, isVideoFile, mimeOf, outputFileName, outputName } from './video-format';

describe('video-format', () => {
  it('extracts a safe input extension', () => {
    expect(inputExtOf('Holiday.MOV')).toBe('mov');
    expect(inputExtOf('noext')).toBe('unknown');
    expect(inputExtOf('weird.ext with space')).toBe('unknown');
    expect(inputExtOf('a.toolongext')).toBe('unknown');
  });
  it('builds converter ids', () => {
    expect(converterId('mov', 'mp4')).toBe('mov-to-mp4');
  });
  it('detects video files', () => {
    expect(isVideoFile('video/quicktime')).toBe(true);
    expect(isVideoFile('', 'x.mkv')).toBe(true);
    expect(isVideoFile('application/pdf', 'x.mp4')).toBe(false);
    expect(isVideoFile('', 'x.txt')).toBe(false);
  });
  it('names the output after the input base name', () => {
    expect(outputName('clip.final.mov', 'webm')).toBe('clip.final.webm');
    expect(outputName('', 'gif')).toBe('video.gif');
    expect(outputName('.hidden', 'mp4')).toBe('.hidden.mp4');
  });
  it('uses fixed internal file names', () => {
    expect(inputFileName('mov')).toBe('input.mov');
    expect(inputFileName('../x')).toBe('input.bin');
    expect(outputFileName('gif')).toBe('output.gif');
    expect(mimeOf('webm')).toBe('video/webm');
  });
  it('builds codec arguments per format', () => {
    const mp4 = buildArgs('mov', 'mp4');
    expect(mp4.slice(0, 2)).toEqual(['-i', 'input.mov']);
    expect(mp4).toContain('libx264');
    expect(mp4).toContain('aac');
    expect(mp4.at(-1)).toBe('output.mp4');
    const webm = buildArgs('mp4', 'webm');
    expect(webm).toContain('libvpx');
    expect(webm).toContain('yuv420p');
    expect(webm.join(' ')).toContain('trunc(iw/2)*2');
    expect(webm).toContain('libvorbis');
    expect(webm.at(-1)).toBe('output.webm');
    const fromGif = buildArgs('gif', 'webm');
    expect(fromGif).toContain('yuva420p');
    expect(fromGif).toContain('-auto-alt-ref');
    expect(webm).not.toContain('yuva420p');
    const gif = buildArgs('mp4', 'gif');
    expect(gif).toContain('-an');
    expect(gif.at(-1)).toBe('output.gif');
  });
  it('formats bytes', () => {
    expect(formatBytes(2048)).toBe('2.0 KB');
  });
});
