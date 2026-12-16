import { beforeAll, describe, expect, it } from 'vitest';
import { OCR_LANGUAGES, OCR_LANG_FOLDER, OCR_PATH, OCR_VERSION, ocrLangUrl, ocrLanguage } from './ocr-assets';

type Fs = { readFileSync(p: string, enc?: string): string };
let fs: Fs;
beforeAll(async () => {
  const name = 'node:fs';
  fs = (await import(/* @vite-ignore */ name)) as Fs;
});

describe('OCR assets', () => {
  it('versions the engine folder', () => expect(OCR_PATH).toBe(`/ocr/${OCR_VERSION}`));
  it('builds the address of a language file', () => {
    expect(ocrLangUrl('pol')).toBe(`/ocr-lang/${OCR_LANG_FOLDER}/pol.traineddata.gz`);
    expect(ocrLangUrl('eng', 'https://x.test')).toBe(`https://x.test/ocr-lang/${OCR_LANG_FOLDER}/eng.traineddata.gz`);
  });
  it('finds languages by code', () => {
    expect(ocrLanguage('ukr')?.name).toBe('Ukrainian');
    expect(ocrLanguage('xx')).toBeUndefined();
  });
  it('has one entry per language, in the pinned data list, with a size', () => {
    const list = fs.readFileSync('../deploy/ocr-data.sha256', 'utf8');
    for (const l of OCR_LANGUAGES) {
      expect(list).toContain(`${l.code}.traineddata`);
      expect(l.bytes).toBeGreaterThan(100_000);
    }
    expect(new Set(OCR_LANGUAGES.map((l) => l.code)).size).toBe(OCR_LANGUAGES.length);
  });
  it('uses the folder that deploy/fetch-ocr-data.sh writes', () => {
    const script = fs.readFileSync('../deploy/fetch-ocr-data.sh', 'utf8');
    const rev = /^rev=([0-9a-f]{40})/m.exec(script)?.[1];
    expect(rev && `tessdata-fast-${rev.slice(0, 7)}`).toBe(OCR_LANG_FOLDER);
  });
});
