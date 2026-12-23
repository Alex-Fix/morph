import { describe, expect, it } from 'vitest';
import { cleanJpeg, cleanPng, readPicture } from './picture-bytes';

const seg = (marker: number, ...data: number[]) => [0xff, marker, 0, data.length + 2, ...data];
const str = (b: Uint8Array) => String.fromCharCode(...b);
const ascii = (s: string) => Array.from(s, (c) => c.charCodeAt(0));
const sof = seg(0xc0, 8, 0, 20, 0, 30, 1, 1, 0x11, 0);
const scan = [...seg(0xda, 1, 1, 0, 0, 63, 0), 1, 2, 3, 0xff, 0xd9];
const jpeg = new Uint8Array([0xff, 0xd8, ...seg(0xe0, ...ascii('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0), ...seg(0xe1, ...ascii('Exif\0\0GPS 52.1')), ...seg(0xe2, ...ascii('ICC_PROFILE\0\x01\x01colours')), ...seg(0xed, ...ascii('author')), ...sof, ...seg(0xfe, ...ascii('note')), ...scan]);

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
    const text = str(cleanJpeg(jpeg)!);
    expect(text).not.toMatch(/GPS|author|note/);
    expect(text).toContain('colours');
    expect(text).toContain('JFIF');
    expect(readPicture(cleanJpeg(jpeg)!)).toEqual({ type: 'jpeg', w: 30, h: 20 });
    expect([...cleanJpeg(jpeg)!.slice(-scan.length)]).toEqual(scan);
  });
  it('ends a JPEG where its picture ends: no second picture, preview or anything else behind it', () => {
    const second = [0xff, 0xd8, ...ascii('uncropped original'), 0xff, 0xd9];
    expect(cleanJpeg(new Uint8Array([...jpeg, ...second, ...ascii('MotionPhoto')]))).toEqual(cleanJpeg(jpeg));
    expect(str(cleanJpeg(new Uint8Array([...jpeg.slice(0, -2), ...second]))!)).not.toContain('uncropped');
  });
  it('keeps all scans of a progressive JPEG and drops what stands between them', () => {
    const sos = seg(0xda, 1, 1, 0, 0, 63, 0);
    const table = seg(0xc4, 0, 7, 7);
    const data = [1, 0xff, 0, 2, 0xff, 0xd0, 3]; // with a stuffed byte and a restart mark
    const b = new Uint8Array([0xff, 0xd8, ...sof, ...sos, ...data, ...seg(0xfe, ...ascii('secret')), ...seg(0xe1, ...ascii('Exif')), ...table, ...sos, ...data, 0xff, 0xd9]);
    expect([...cleanJpeg(b)!]).toEqual([0xff, 0xd8, ...sof, ...sos, ...data, ...table, ...sos, ...data, 0xff, 0xd9]);
  });
  it('keeps of the application parts only plain JFIF, colour profiles and the colour coding', () => {
    const b = new Uint8Array([0xff, 0xd8, ...seg(0xe0, ...ascii('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 1, 1, ...ascii('RGB')), ...seg(0xe0, ...ascii('JFXX\0thumb')), ...seg(0xe2, ...ascii('MPF\0index')), ...seg(0xe2, ...ascii('FPXR\0')),
      ...seg(0xee, ...ascii('Adobe'), 0, 100, 0, 0, 0, 0, 1, ...ascii('extra')), ...seg(0xee, ...ascii('Other')), ...sof, ...scan]);
    const out = str(cleanJpeg(b)!);
    expect(out).toMatch(/JFIF[^]*Adobe/);
    expect(out).not.toMatch(/RGB|JFXX|MPF|FPXR|Other|extra/);
    expect(cleanJpeg(new Uint8Array([0xff, 0xd8, ...sof]))).toBeNull();
  });
  it('keeps only the first picture of a moving PNG, and no texts', () => {
    const chunk = (type: string, ...data: number[]) => [0, 0, 0, data.length, ...ascii(type), ...data, 0, 0, 0, 0];
    const head = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    const keep = [...head, ...chunk('IHDR', ...Array(13).fill(1)), ...chunk('IDAT', 5)];
    const b = [...head, ...chunk('IHDR', ...Array(13).fill(1)), ...chunk('acTL', 1), ...chunk('fcTL', 1), ...chunk('tEXt', ...ascii('author')), ...chunk('eXIf', 1), ...chunk('IDAT', 5), ...chunk('fcTL', 2), ...chunk('fdAT', 6), ...chunk('IEND'), ...ascii('behind')];
    expect([...cleanPng(new Uint8Array(b))!]).toEqual([...keep, ...chunk('IEND')]);
    expect(cleanPng(new Uint8Array(keep))).toBeNull();
  });
});
