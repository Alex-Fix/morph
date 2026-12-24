import { describe, expect, it } from 'vitest';
import { checkImageFile } from '../../core/files/image-check';
import { BG_IMAGE, MAX_FILE_BYTES, detectKind, fitWithin, formatBytes, outputName, viewZoom } from './bg-image';

describe('input checks', () => {
  it('accepts PNG, JPEG and WebP by type or, without a type, by extension', () => {
    expect(detectKind('image/png', 'a')).toBe('png');
    expect(detectKind('image/jpeg', 'a.bin')).toBe('jpeg');
    expect(detectKind('', 'photo.JPG')).toBe('jpeg');
    expect(detectKind('', 'x.webp')).toBe('webp');
    expect(detectKind('image/gif', 'x.png')).toBeNull();
    expect(detectKind('', 'x.heic')).toBeNull();
  });
  it('rejects other types, empty files and files over 25 MB', () => {
    expect(checkImageFile({ type: 'image/png', name: 'a.png', size: 1000 }, BG_IMAGE)).toBeNull();
    expect(checkImageFile({ type: 'image/svg+xml', name: 'a.svg', size: 10 }, BG_IMAGE)).toBe('type');
    expect(checkImageFile({ type: 'image/png', name: 'a.png', size: 0 }, BG_IMAGE)).toBe('empty');
    expect(checkImageFile({ type: 'image/png', name: 'a.png', size: MAX_FILE_BYTES }, BG_IMAGE)).toBeNull();
    expect(checkImageFile({ type: 'image/png', name: 'a.png', size: MAX_FILE_BYTES + 1 }, BG_IMAGE)).toBe('too-big');
  });
});

describe('fitWithin', () => {
  it('leaves small pictures alone', () => expect(fitWithin(800, 600, 4096)).toEqual({ width: 800, height: 600, scaled: false }));
  it('scales the longest side down to the cap, keeping the shape', () => {
    expect(fitWithin(8192, 4096, 4096)).toEqual({ width: 4096, height: 2048, scaled: true });
    expect(fitWithin(3000, 12000, 4096)).toEqual({ width: 1024, height: 4096, scaled: true });
  });
  it('never makes a side zero', () => expect(fitWithin(100000, 10, 4096).height).toBe(1));
});

describe('viewZoom', () => {
  it('enlarges small pictures up to 4 times and leaves the others alone', () => {
    expect(viewZoom(160, 120)).toBe(3);
    expect(viewZoom(20, 32)).toBe(4);
    expect(viewZoom(300, 480)).toBe(1);
    expect(viewZoom(1024, 700)).toBe(1);
  });
});

describe('names', () => {
  it('builds the download name from the source name', () => {
    expect(outputName('holiday.photo.jpg', 'png')).toBe('holiday.photo-cutout.png');
    expect(outputName('', 'webp')).toBe('image-cutout.webp');
    expect(outputName('a/b:c.png', 'png')).toBe('a_b_c-cutout.png');
  });
  it('formats sizes', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(4574861)).toBe('4.4 MB');
    expect(formatBytes(2048)).toBe('2 KB');
  });
});
