import { describe, expect, it } from 'vitest';
import { looksBinary } from './text-guard';

describe('looksBinary', () => {
  it('accepts normal text, CSV, other scripts and empty input', () => {
    expect(looksBinary('')).toBe(false);
    expect(looksBinary('a,b,c\n1,2,3\r\n\ttabbed\f')).toBe(false);
    expect(looksBinary('Привет, мир 你好 😀 é')).toBe(false);
  });
  it('still opens a Latin-1 file read as UTF-8 (replacement characters only)', () => {
    expect(looksBinary('name;city\nJos\ufffd;M\ufffdlaga\n'.repeat(50))).toBe(false);
  });
  it('rejects binary: NUL bytes, PNG and JPEG headers, UTF-16', () => {
    expect(looksBinary('abc\u0000def')).toBe(true);
    expect(looksBinary('\ufffdPNG\r\n\u001a\n\u0000\u0000\u0000\rIHDR')).toBe(true);
    expect(looksBinary('\ufffd\ufffd\ufffd\ufffd\u0000\u0010JFIF\u0000\u0001')).toBe(true);
    expect(looksBinary('a\u0000b\u0000c\u0000')).toBe(true);
  });
  it('rejects text packed with control characters', () => {
    expect(looksBinary('\u0001\u0002\u0003 abc')).toBe(true);
  });
});
