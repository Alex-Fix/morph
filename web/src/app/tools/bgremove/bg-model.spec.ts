import { beforeAll, describe, expect, it } from 'vitest';
import { BG_FAILURE_TEXT, BG_MODEL, BgError, bgModelUrl, classifyDecodeError, classifyRunError, looksLikeNotInstalled, sha256Hex } from './bg-model';

type Fs = { readFileSync(p: string, enc?: string): any };
let fs: Fs;
beforeAll(async () => {
  const name = 'node:fs';
  fs = (await import(/* @vite-ignore */ name)) as Fs;
});

describe('background-removal model manifest', () => {
  it('serves the model from our own /models/ folder, with the revision in the folder name', () => {
    expect(bgModelUrl()).toBe('/models/u2netp-7112208/onnx/model.onnx');
    expect(BG_MODEL.folder).toMatch(/^u2netp-[0-9a-f]{7}$/);
    expect(BG_MODEL.bytes).toBeGreaterThan(4e6);
    expect(BG_MODEL.bytes).toBeLessThan(50e6);
  });
  it('agrees with deploy/models.sha256 (path and checksum)', () => {
    const lines = (fs.readFileSync('../deploy/models.sha256', 'utf8') as string).split('\n').filter((l) => l.trim() && !l.startsWith('#')).map((l) => l.trim().split(/\s+/));
    const mine = lines.filter(([, p]) => p.startsWith(`${BG_MODEL.folder}/`));
    expect(mine).toEqual([[BG_MODEL.sha256, `${BG_MODEL.folder}/${BG_MODEL.file}`]]);
    expect(lines.filter(([, p]) => p.startsWith('u2netp-'))).toHaveLength(1);
  });
  it('agrees with the pinned revision in deploy/fetch-models.sh', () => {
    const script = fs.readFileSync('../deploy/fetch-models.sh', 'utf8') as string;
    expect(script).toContain(`[${BG_MODEL.folder}]=BritishWerewolf/U-2-Netp`);
    expect(script).toMatch(new RegExp(`\\[${BG_MODEL.folder}\\]=${BG_MODEL.folder.slice(-7)}[0-9a-f]{33}`));
  });
});

describe('sha256Hex', () => {
  it('matches a known value', async () => {
    expect(await sha256Hex(new TextEncoder().encode('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});

describe('failures', () => {
  it('has a text for every failure and carries it in the error', () => {
    for (const f of Object.keys(BG_FAILURE_TEXT) as (keyof typeof BG_FAILURE_TEXT)[]) expect(new BgError(f).message).toBe(BG_FAILURE_TEXT[f]);
    expect(BG_FAILURE_TEXT['too-large']).toContain('25 MB');
  });
  it('recognises out-of-memory errors from the runtime', () => {
    expect(classifyRunError(new Error('Aborted(). Cannot allocate memory'))).toBe('memory');
    expect(classifyRunError(new RangeError('Array buffer allocation failed'))).toBe('memory');
    expect(classifyRunError(new Error('something else'))).toBe('engine');
    expect(classifyRunError(new BgError('corrupt'))).toBe('corrupt');
  });
  it('tells a decode that ran out of memory from an unreadable file', () => {
    expect(classifyDecodeError(new RangeError('Array buffer allocation failed'))).toBe('memory');
    expect(classifyDecodeError(new DOMException('x', 'NotReadableError'))).toBe('memory');
    expect(classifyDecodeError(new DOMException('The source image could not be decoded.', 'InvalidStateError'))).toBe('image');
    expect(classifyDecodeError(new Error('Out of memory'))).toBe('memory');
    expect(classifyDecodeError(undefined)).toBe('image');
  });
  it('treats an html page served in place of the file as "not installed"', () => {
    expect(looksLikeNotInstalled('text/html; charset=utf-8')).toBe(true);
    expect(looksLikeNotInstalled('application/octet-stream')).toBe(false);
    expect(looksLikeNotInstalled(null)).toBe(false);
  });
});
