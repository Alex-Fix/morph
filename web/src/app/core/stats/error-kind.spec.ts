import { describe, expect, it } from 'vitest';
import { ToolError } from '../tool-runner/tool-runner';
import { errorKind, guardError } from './error-kind';

const withKind = (kind: unknown) => Object.assign(new Error('Mr.Kowalski'), { kind });
const withName = (name: string) => Object.assign(new Error('Mr.Kowalski'), { name });

describe('errorKind', () => {
  it('names the kinds of the tools and the errors of the browser', () => {
    expect(errorKind(new ToolError('Not a PDF.', 'pdf_invalid'))).toBe('pdf_invalid');
    expect(errorKind(withKind('not-installed'))).toBe('not-installed');
    expect(errorKind(new TypeError('x'))).toBe('TypeError');
    expect(errorKind(new DOMException('x', 'QuotaExceededError'))).toBe('QuotaExceededError');
  });

  it('replaces everything else by a fixed word', () => {
    for (const e of [withName('Kowalski'), new ToolError('x', 'kowalski'), 'Mr.Kowalski', { kind: 'kowalski' }, null, undefined]) expect(errorKind(e)).toBe('unexpected');
    for (const kind of ['kowalski', 7, { toString: () => 'kowalski' }]) expect(errorKind(withKind(kind))).toBe('Error');
  });
});

describe('guardError', () => {
  it('drops the message and an unknown type of an old event', () => {
    const old = { status: 'error' as const, errorType: 'Kowalski', errorMessage: 'Cannot open Mr.Kowalski' };
    expect(guardError(old)).toEqual({ status: 'error', errorType: 'unexpected' });
    expect(guardError({ ...old, errorType: 'pdf_read' })).toEqual({ status: 'error', errorType: 'pdf_read' });
  });

  it('leaves no error details on an event that worked, which the server would reject', () => {
    expect(JSON.stringify(guardError({ status: 'ok' as const, errorType: 'pdf_read' }))).toBe('{"status":"ok"}');
  });
});

describe('the list of kinds', () => {
  // The tests run from web/. node:fs is loaded dynamically so the browser tsconfig needs no node types.
  type Fs = { readFileSync(p: string, enc: string): string; readdirSync(p: string, o: { recursive: true }): string[] };
  /** Where the code writes a kind down. */
  const PLACES = [
    /\bnew \w*Error\(.*/g, /\bfail\(.*/g, /\bkind(?:: string)? = '.*?'/g, /\bFAILURE_KINDS = \[[^\]]*\]/g,
    /\btype (?:StatsError|SttErrorKind|BgFailure|DownloadFailure) =[^;]*/g, /\{ text: '[^']*', kind: '.*?'/g,
  ];
  /** Words on those lines that are not the kind of an error: a locale, arguments of other calls and reasons that only the page reads. */
  const OTHER = new Set(['en', 'null', 'digits', 'missing', 'canvas', 'format']);

  it('has every kind that the tools use, so that none is reported as unexpected', async () => {
    const name = 'node:fs';
    const fs = (await import(/* @vite-ignore */ name)) as Fs;
    const sources = fs.readdirSync('src/app', { recursive: true }).filter((f) => f.endsWith('.ts') && !/\.(spec|testing)\.ts$|[\\/]lang[\\/]/.test(f));
    const kinds = new Set<string>();
    for (const f of sources) {
      const text = fs.readFileSync(`src/app/${f}`, 'utf8');
      for (const place of PLACES) for (const [line] of text.matchAll(place)) for (const [, k] of line.matchAll(/'([a-z][a-z0-9]*(?:[_-][a-z0-9]+)*)'/g)) kinds.add(k);
    }
    expect(kinds.size).toBeGreaterThan(80);
    expect([...kinds].filter((k) => !OTHER.has(k) && errorKind(withKind(k)) !== k)).toEqual([]);
  });

  it('fits the rule of the server for errorType', () => {
    for (const k of ['unexpected', 'not-installed', 'QuotaExceededError']) expect(k).toMatch(/^[A-Za-z0-9_.-]{1,64}$/);
  });
});
