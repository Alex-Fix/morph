import { describe, expect, it } from 'vitest';
import { acceptDataFiles, dataFileName } from './sandbox-files';
import { SANDBOX_LIMITS as LIMITS } from './sandbox-model';

describe('data files', () => {
  it('makes safe names', () => {
    expect(dataFileName('a.csv')).toBe('a.csv');
    expect(dataFileName('../../etc/passwd')).toBe('passwd');
    expect(dataFileName('C:\\dir\\x.txt')).toBe('x.txt');
    expect(dataFileName('..')).toBe('file');
    expect(dataFileName('.hidden')).toBe('hidden');
    expect(dataFileName('a\u0000b<c>.txt')).toBe('a_b_c_.txt');
    expect(dataFileName('')).toBe('file');
  });
  it('replaces the invisible marks that change the reading direction', () => {
    expect(dataFileName('invoice\u202efdp.exe')).toBe('invoice_fdp.exe');
    for (const c of ['\u200e', '\u200f', '\u202a', '\u202b', '\u202c', '\u202d', '\u202e', '\u2066', '\u2067', '\u2068', '\u2069']) expect(dataFileName(`a${c}b.txt`)).toBe('a_b.txt');
    expect(dataFileName('שלום.txt')).toBe('שלום.txt');
  });
  it('shortens long names and keeps the extension', () => {
    const n = dataFileName('a'.repeat(300) + '.json');
    expect(n.length).toBe(100);
    expect(n.endsWith('.json')).toBe(true);
  });
  it('makes names unique', () => {
    const taken = new Set(['a.txt', 'a-2.txt']);
    expect(dataFileName('a.txt', taken)).toBe('a-3.txt');
    expect(dataFileName('b', new Set(['b']))).toBe('b-2');
  });
  it('applies the limits', () => {
    const big = { name: 'big', size: LIMITS.maxInputFileBytes + 1 };
    const ok = { name: 'ok', size: 10 };
    expect(acceptDataFiles([], [ok, big])).toEqual({ accepted: [ok], rejected: 1, reason: 'too_big' });
    const many = Array.from({ length: LIMITS.maxInputFiles + 2 }, (_, i) => ({ name: `f${i}`, size: 1 }));
    const r = acceptDataFiles([], many);
    expect(r.accepted).toHaveLength(LIMITS.maxInputFiles);
    expect(r.reason).toBe('too_many');
    const half = LIMITS.maxInputTotalBytes / 2;
    const t = acceptDataFiles([{ name: 'x', size: half }], [{ name: 'y', size: half }, { name: 'z', size: 1 }]);
    expect(t.accepted.map((f) => f.name)).toEqual(['y']);
    expect(t.reason).toBe('total');
  });
});
