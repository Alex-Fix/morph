import { beforeAll, describe, expect, it } from 'vitest';
import { ModelDownloadError, SPEECH_MODELS, classifyFailure, failureText, looksLikeNotInstalled, modelById, modelFileUrl, modelProgress } from './speech-models';

type Fs = { readFileSync(p: string, enc?: string): any };
let fs: Fs;
beforeAll(async () => {
  const name = 'node:fs';
  fs = (await import(/* @vite-ignore */ name)) as Fs;
});

describe('speech model catalog', () => {
  it('has the two choices with sensible sizes', () => {
    expect(SPEECH_MODELS.map((m) => m.id)).toEqual(['tiny', 'base']);
    const [tiny, base] = SPEECH_MODELS;
    expect(tiny.bytes).toBeGreaterThan(35e6);
    expect(tiny.bytes).toBeLessThan(50e6);
    expect(base.bytes).toBeGreaterThan(70e6);
    expect(base.bytes).toBeLessThan(90e6);
  });
  it('builds absolute urls under /models/ on our own origin', () => {
    const m = modelById('base')!;
    expect(modelFileUrl(m, 'config.json')).toBe('/models/whisper-base-64da572/config.json');
    for (const x of SPEECH_MODELS) for (const f of x.files) expect(modelFileUrl(x, f.path)).toMatch(/^\/models\/whisper-(tiny|base)-[0-9a-f]{7}\/[\w./-]+$/);
    expect(modelById('large')).toBeUndefined();
  });
  it('puts the pinned revision in each folder name, matching fetch-models.sh', () => {
    const script = fs.readFileSync('../deploy/fetch-models.sh', 'utf8') as string;
    for (const m of SPEECH_MODELS) {
      expect(m.folder).toMatch(/^whisper-(tiny|base)-[0-9a-f]{7}$/);
      expect(script).toContain(`[${m.folder}]=`);
      expect(script).toMatch(new RegExp(`\\[${m.folder}\\]=${m.folder.slice(-7)}[0-9a-f]{33}`));
    }
  });
  it('lists exactly the whisper files that deploy/models.sha256 lists (other tools keep their own models in it)', () => {
    const listed = (fs.readFileSync('../deploy/models.sha256', 'utf8') as string).split('\n').filter((l) => l.trim() && !l.startsWith('#')).map((l) => l.trim().split(/\s+/)[1]).filter((p) => p.startsWith('whisper-')).sort();
    const ours = SPEECH_MODELS.flatMap((m) => m.files.map((f) => `${m.folder}/${f.path}`)).sort();
    expect(ours).toEqual(listed);
  });
  it('needs the files transformers.js loads for 8-bit models', () => {
    for (const m of SPEECH_MODELS) {
      const paths = m.files.map((f) => f.path);
      for (const p of ['config.json', 'generation_config.json', 'preprocessor_config.json', 'tokenizer.json', 'tokenizer_config.json', 'onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx']) expect(paths).toContain(p);
    }
  });
});

describe('failures', () => {
  it('maps a missing file to "not installed"', () => {
    expect(classifyFailure(new Error('x'), 404)).toBe('not-installed');
    expect(classifyFailure(new TypeError('Failed to fetch'))).toBe('interrupted');
    expect(classifyFailure(new DOMException('full', 'QuotaExceededError'))).toBe('storage');
    expect(classifyFailure(new ModelDownloadError('corrupt'))).toBe('corrupt');
  });
  it('has a message for every kind and never shows a path', () => {
    for (const k of ['not-installed', 'interrupted', 'storage', 'unsupported', 'corrupt'] as const) expect(failureText(k)).not.toMatch(/\/models\//);
    expect(failureText('not-installed')).toBe('The speech model is not installed on this server.');
  });
  it('spots a page served in place of a missing file', () => {
    expect(looksLikeNotInstalled('text/html; charset=utf-8', 'config.json')).toBe(true);
    expect(looksLikeNotInstalled('application/json', 'config.json')).toBe(false);
    expect(looksLikeNotInstalled(null, 'config.json')).toBe(false);
  });
  it('keeps progress between 0 and 1', () => {
    const m = SPEECH_MODELS[0];
    expect(modelProgress(m, -5)).toBe(0);
    expect(modelProgress(m, m.bytes / 2)).toBeCloseTo(0.5);
    expect(modelProgress(m, m.bytes * 3)).toBe(1);
  });
});
