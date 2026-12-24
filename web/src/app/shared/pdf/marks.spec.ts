import { describe, expect, it } from 'vitest';
import { hasMarks, orderPoints } from './marks';

describe('marks', () => {
  it('knows which texts have marks', () => {
    expect(hasMarks('שלום é łódź 漢')).toBe(false);
    expect(hasMarks('שָ')).toBe(true);
    expect(hasMarks('x\u0301')).toBe(true);
  });
  it('puts the dots of a Hebrew letter before its vowels and keeps the rest', () => {
    // shin, dagesh, qamats, shin dot, as Unicode orders them (NFC): dot, dagesh, vowel
    expect(orderPoints('\u05e9\u05b8\u05bc\u05c1')).toBe('\u05e9\u05c1\u05bc\u05b8');
    expect(orderPoints('\u05d1\u05b0\u05bc\u05e8\u05b5')).toBe('\u05d1\u05bc\u05b0\u05e8\u05b5');
    expect(orderPoints('\u05d5\u05b9\u05bc')).toBe('\u05d5\u05bc\u05b9');
    expect(orderPoints('\u05d4\u05b7\u05bd')).toBe('\u05d4\u05b7\u05bd'); // vowel and meteg stay as they were
    expect(orderPoints('a\u0301\u0323')).toBe('a\u0301\u0323');
  });
});
