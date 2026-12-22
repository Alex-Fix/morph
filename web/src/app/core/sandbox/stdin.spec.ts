import { describe, expect, it } from 'vitest';
import { StdinFeeder, stdinLines } from './stdin';

describe('stdin', () => {
  it('splits into lines, ignoring one final line break', () => {
    expect(stdinLines('')).toEqual([]);
    expect(stdinLines('a')).toEqual(['a']);
    expect(stdinLines('a\nb\n')).toEqual(['a', 'b']);
    expect(stdinLines('a\n\nb')).toEqual(['a', '', 'b']);
    expect(stdinLines('a\r\nb\rc')).toEqual(['a', 'b', 'c']);
    expect(stdinLines('\n')).toEqual(['']);
  });
  it('feeds one line per call and then ends', () => {
    const f = new StdinFeeder('1\n2');
    expect([f.next(), f.next(), f.next(), f.next()]).toEqual(['1', '2', null, null]);
  });
});
