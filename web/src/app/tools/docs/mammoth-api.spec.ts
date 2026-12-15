import { describe, expect, it } from 'vitest';
import { mammothApi } from './mammoth-api';

describe('mammothApi', () => {
  const api = { convertToHtml: () => 1 };
  it('uses the namespace itself when the API sits on it (Node)', () => {
    expect(mammothApi(api)).toBe(api);
  });
  it('uses the default export when the bundle puts the API there (browser)', () => {
    expect(mammothApi({ default: api })).toBe(api);
  });
  it('ignores a non-object default', () => {
    const ns = { default: 'x', convertToHtml: () => 1 };
    expect(mammothApi(ns)).toBe(ns);
  });
});
