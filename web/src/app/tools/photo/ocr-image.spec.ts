import { describe, expect, it } from 'vitest';
import { checkImageFile } from '../../core/files/image-check';
import { MAX_OCR_BYTES, OCR_IMAGE, cleanOcrText, defaultOcrLanguage, ocrImageType, ocrTextName, textRows } from './ocr-image';
import { OCR_LANGUAGES } from '../../core/ocr/ocr-assets';

const file = (name: string, type: string, size = 1000) => ({ name, type, size });

describe('ocrImageType', () => {
  it('accepts PNG, JPEG and WebP by type', () => {
    expect(ocrImageType(file('a', 'image/png'))).toBe('image/png');
    expect(ocrImageType(file('a', 'IMAGE/JPEG'))).toBe('image/jpeg');
    expect(ocrImageType(file('a', 'image/webp'))).toBe('image/webp');
  });
  it('falls back to the extension when the type is missing', () => {
    expect(ocrImageType(file('scan.JPG', ''))).toBe('image/jpeg');
    expect(ocrImageType(file('scan.webp', 'application/octet-stream'))).toBe('image/webp');
  });
  it('refuses other files, and trusts a known wrong type over the extension', () => {
    expect(ocrImageType(file('a.gif', 'image/gif'))).toBeNull();
    expect(ocrImageType(file('a.png', 'application/pdf'))).toBeNull();
    expect(ocrImageType(file('noext', ''))).toBeNull();
  });
});

describe('OCR_IMAGE', () => {
  it('passes a normal image', () => expect(checkImageFile(file('a.png', 'image/png'), OCR_IMAGE)).toBeNull());
  it('reports unsupported, empty and too big', () => {
    expect(checkImageFile(file('a.bmp', 'image/bmp'), OCR_IMAGE)).toBe('type');
    expect(checkImageFile(file('a.png', 'image/png', 0), OCR_IMAGE)).toBe('empty');
    expect(checkImageFile(file('a.png', 'image/png', MAX_OCR_BYTES + 1), OCR_IMAGE)).toBe('too-big');
    expect(checkImageFile(file('a.png', 'image/png', MAX_OCR_BYTES), OCR_IMAGE)).toBeNull();
  });
});

describe('ocrTextName', () => {
  it('replaces the extension', () => {
    expect(ocrTextName('receipt.png')).toBe('receipt-text.txt');
    expect(ocrTextName('my.scan.final.JPEG')).toBe('my.scan.final-text.txt');
  });
  it('has a fallback for pasted images without a name', () => {
    expect(ocrTextName('')).toBe('image-text.txt');
    expect(ocrTextName('.png')).toBe('.png-text.txt');
  });
});

describe('cleanOcrText', () => {
  it('trims, unifies line breaks and collapses blank runs', () => {
    expect(cleanOcrText('  Hello  \r\nworld \n\n\n\nEnd\n\n')).toBe('Hello\nworld\n\nEnd');
  });
  it('returns null when nothing was found', () => {
    expect(cleanOcrText(' \n\t\n')).toBeNull();
    expect(cleanOcrText('')).toBeNull();
  });
});

describe('defaultOcrLanguage', () => {
  it('maps every interface language to an installed OCR language', () => {
    for (const ui of ['en', 'pl', 'uk', 'de', 'es', 'fr', 'pt', 'it', 'tr']) {
      expect(OCR_LANGUAGES.some((l) => l.code === defaultOcrLanguage(ui)), ui).toBe(true);
    }
    expect(defaultOcrLanguage('xx')).toBe('eng');
  });
});

describe('textRows', () => {
  it('follows the text between 4 and 20 rows, counting long lines as wrapped', () => {
    expect(textRows('one')).toBe(4);
    expect(textRows('a\n'.repeat(6))).toBe(7);
    expect(textRows('x'.repeat(800))).toBe(10);
    expect(textRows('a\n'.repeat(500))).toBe(20);
  });
});
