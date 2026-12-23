import { describe, expect, it } from 'vitest';
import { cleanJpeg, readPicture } from './picture-bytes';

const seg = (marker: number, ...data: number[]) => [0xff, marker, 0, data.length + 2, ...data];
const ascii = (s: string) => Array.from(s, (c) => c.charCodeAt(0));
const sof = seg(0xc0, 8, 0, 20, 0, 30, 1, 1, 0x11, 0);
const scan = [...seg(0xda, 1, 1, 0, 0, 63, 0), 1, 2, 3, 0xff, 0xd9];
const jpeg = new Uint8Array([0xff, 0xd8, ...seg(0xe0, ...ascii('JFIF\0')), ...seg(0xe1, ...ascii('Exif\0\0GPS 52.1')), ...seg(0xe2, ...ascii('ICC')), ...seg(0xed, ...ascii('author')), ...sof, ...seg(0xfe, ...ascii('note')), ...scan]);

describe('pictures', () => {
  it('reads kind and size from the bytes', () => {
    expect(readPicture(jpeg)).toEqual({ type: 'jpeg', w: 30, h: 20 });
    const png = new Uint8Array(40);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    png.set([0, 0, 1, 0, 0, 0, 0, 5], 16);
    expect(readPicture(png)).toEqual({ type: 'png', w: 256, h: 5 });
  });
  it('knows nothing about other or broken files', () => {
    for (const b of [[], [0xff, 0xd8], [0xff, 0xd8, 0xff, 0xc0, 0xff, 0xff], ascii('GIF89a'), [0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]]) expect(readPicture(new Uint8Array(b))).toBeNull();
  });
  it('removes place, author and notes from a JPEG and keeps the picture and its colours', () => {
    const text = String.fromCharCode(...cleanJpeg(jpeg));
    expect(text).not.toMatch(/GPS|author|note/);
    expect(text).toContain('ICC');
    expect(text).toContain('JFIF');
    expect(readPicture(cleanJpeg(jpeg))).toEqual({ type: 'jpeg', w: 30, h: 20 });
    expect([...cleanJpeg(jpeg).slice(-scan.length)]).toEqual(scan);
  });
});
