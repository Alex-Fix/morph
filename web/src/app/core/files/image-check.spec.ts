import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18n } from '../i18n/i18n.service';
import { DICTS } from '../i18n/test-dicts';
import { ANY_IMAGE, ImageRule, ONLY_WEB_IMAGES, checkImage, checkImageFile, decodeProblem, firstImage, imageProblemText } from './image-check';

const file = (name: string, type = '', body: BlobPart = 'x') => new File([body], name, { type });
const HEIC = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63]);

describe('image checks', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('says what is wrong without opening the file: type, empty, size', () => {
    const rule: ImageRule = { ...ANY_IMAGE, maxBytes: 10 };
    const info = (name: string, type: string, size: number) => ({ name, type, size });
    expect(checkImageFile(info('a.txt', 'text/plain', 5), rule)).toBe('type');
    expect(checkImageFile(info('a.png', 'image/png', 0), rule)).toBe('empty');
    expect(checkImageFile(info('a.png', 'image/png', 11), rule)).toBe('too-big');
    expect(checkImageFile(info('a.HEIC', '', 10), rule)).toBeNull();
    expect(checkImageFile(info('a.png', 'image/png', 1e12), ANY_IMAGE)).toBeNull();
  });

  it('tells a damaged image from one this browser cannot open', async () => {
    expect(await decodeProblem(file('a.png', 'image/png'))).toBe('damaged');
    expect(await decodeProblem(file('a.heic', 'image/heic', HEIC))).toBe('unreadable');
    expect(await decodeProblem(file('IMG_1.jpg', 'image/jpeg', HEIC))).toBe('unreadable');
    expect(await decodeProblem(file('scan.tiff', 'image/tiff'))).toBe('unreadable');
  });

  it('opens the image and lets go of it', async () => {
    const close = vi.fn();
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValueOnce({ close }).mockRejectedValue(new Error('bad')));
    expect(await checkImage(file('a.png'), ANY_IMAGE)).toBeNull();
    expect(close).toHaveBeenCalledOnce();
    expect(await checkImage(file('a.png'), ANY_IMAGE)).toBe('damaged');
  });

  it('prefers a file the tool takes when several are dropped', () => {
    const [txt, png] = [file('a.txt', 'text/plain'), file('b.png', 'image/png')];
    expect(firstImage([txt, png], ANY_IMAGE)).toBe(png);
    expect(firstImage([txt], ANY_IMAGE)).toBe(txt);
  });

  it('has the type sentences in every language', () => {
    for (const [code, dict] of Object.entries(DICTS)) {
      if (dict) for (const text of [ANY_IMAGE.typeText, ONLY_WEB_IMAGES, 'This does not look like an image that browsers can show.']) expect(dict[text], code).toBeTruthy();
    }
  });

  it('names the limit', () => {
    expect(imageProblemText(TestBed.inject(I18n), 'too-big', { ...ANY_IMAGE, maxBytes: 25 * 1024 * 1024 })).toBe('This image is larger than 25 MB. Choose a smaller one.');
  });
});
