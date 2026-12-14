import { describe, expect, it } from 'vitest';
import { clampQuality, converterId, DEFAULT_QUALITY, detectFormat, extOf, formatBytes, mimeOf, outputName, supportsQuality } from './image-format';

describe('image-format', () => {
  it('detects by mime type', () => {
    expect(detectFormat('image/png')).toBe('png');
    expect(detectFormat('image/jpeg')).toBe('jpeg');
    expect(detectFormat('image/webp')).toBe('webp');
    expect(detectFormat('image/gif', 'a.png')).toBeNull();
  });
  it('falls back to the extension when the mime type is empty', () => {
    expect(detectFormat('', 'Photo.JPG')).toBe('jpeg');
    expect(detectFormat('', 'a.webp')).toBe('webp');
    expect(detectFormat('', 'a.txt')).toBeNull();
    expect(detectFormat('', 'noext')).toBeNull();
  });
  it('builds converter ids and extensions', () => {
    expect(converterId('png', 'webp')).toBe('png-to-webp');
    expect(extOf('jpeg')).toBe('jpg');
    expect(mimeOf('webp')).toBe('image/webp');
  });
  it('only lossy formats take quality', () => {
    expect(supportsQuality('png')).toBe(false);
    expect(supportsQuality('jpeg')).toBe(true);
    expect(supportsQuality('webp')).toBe(true);
  });
  it('clamps quality', () => {
    expect(clampQuality(5)).toBe(1);
    expect(clampQuality(-1)).toBe(0.01);
    expect(clampQuality(NaN)).toBe(DEFAULT_QUALITY);
    expect(clampQuality(0.5)).toBe(0.5);
  });
  it('names the output', () => {
    expect(outputName('holiday.photo.png', 'jpeg')).toBe('holiday.photo.jpg');
    expect(outputName('noext', 'webp')).toBe('noext.webp');
    expect(outputName('.png', 'webp')).toBe('.png.webp');
    expect(outputName('  ', 'png')).toBe('image.png');
  });
  it('formats sizes', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(3 * 1024 * 1024)).toBe('3.0 MB');
  });
});
