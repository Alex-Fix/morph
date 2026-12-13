import { describe, expect, it } from 'vitest';
import { looksBinary } from './text-guard';

describe('looksBinary', () => {
  it('accepts normal text, CSV, other scripts and empty input', () => {
    expect(looksBinary('')).toBe(false);
    expect(looksBinary('a,b,c\n1,2,3\r\n\ttabbed\f')).toBe(false);
    expect(looksBinary('Привет, мир 你好 😀 é')).toBe(false);
  });
  it('rejects a NUL byte and decoded binary', () => {
    expect(looksBinary('abc\u0000def')).toBe(true);
    expect(looksBinary('�PNG\r\n\u001a\n\u0000\u0000��')).toBe(true);
    expect(looksBinary('�'.repeat(50) + 'text')).toBe(true);
  });
  it('tolerates the odd replacement character in long text', () => {
    expect(looksBinary('x'.repeat(2000) + '�')).toBe(false);
  });
});
