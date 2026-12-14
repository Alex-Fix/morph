import { describe, expect, it } from 'vitest';
import { PRESETS, explainRegex, redosRisk } from './regex-explain';

const say = (p: string) => explainRegex(p).map((x) => `${'  '.repeat(x.depth)}${x.token} = ${x.meaning}`);

describe('explainRegex', () => {
  it('explains classes, quantifiers and anchors', () => {
    expect(say('^\\d+-[a-z]{2,3}$')).toEqual([
      '^ = start of the text (or of a line with the m flag)',
      '\\d+ = a digit, one or more times',
      '- = the text "-"',
      '[a-z]{2,3} = one of a to z, 2 to 3 times',
      '$ = end of the text (or of a line with the m flag)',
    ]);
  });
  it('indents groups and names them', () => {
    const r = say('(?<year>\\d{4})-(?:a|b)');
    expect(r[0]).toBe('(?<year> = capture group named "year"');
    expect(r[1]).toBe('  \\d{4} = a digit, exactly 4 times');
    expect(r[2]).toBe(') = end of group');
    expect(r.some((l) => l.includes('a group that is not captured'))).toBe(true);
    expect(r.some((l) => l.trim().startsWith('| = or'))).toBe(true);
  });
  it('explains lookarounds, lazy quantifiers and backreferences', () => {
    expect(say('a+?')[0]).toContain('one or more times, as few as possible');
    expect(say('(?=x)')[0]).toContain('lookahead');
    expect(say('(?<!x)')[0]).toContain('negative lookbehind');
    expect(say('(a)\\1').some((l) => l.includes('same text as group 1'))).toBe(true);
  });
  it('explains negated classes and never throws on odd input', () => {
    expect(say('[^abc]')[0]).toContain('any character except "a", "b", "c"');
    for (const p of ['(', ')', '[', '\\', 'a{', '(?<', '*', '\\k<', '\\p{']) expect(() => explainRegex(p)).not.toThrow();
  });
});

describe('redosRisk', () => {
  it('flags nested repetition', () => {
    expect(redosRisk('(a+)+$')).toMatch(/own repetition/);
    expect(redosRisk('(\\w+\\s?)*')).not.toBeNull();
    expect(redosRisk('(x*)*')).not.toBeNull();
    expect(redosRisk('(a|aa)+')).not.toBeNull();
    expect(redosRisk('(\\w|\\d)+')).not.toBeNull();
  });
  it('flags identical alternatives under a repeat', () => {
    expect(redosRisk('(a|a)*')).toMatch(/same/);
    expect(redosRisk('(a|.*)*')).not.toBeNull();
  });
  it('leaves ordinary patterns alone', () => {
    for (const p of ['^\\d+-\\d+$', '(ab)+', '(a|b)*', '[a-z]+@[a-z]+\\.com', '(\\d{3})-(\\d{4})', '(?:\\.\\d+)?', '\\(a+\\)+', '^(\\w+\\.)+$', '(?=a+)+']) expect(redosRisk(p)).toBeNull();
  });
});

describe('presets', () => {
  it('each preset is a valid pattern and matches its own sample', () => {
    for (const p of PRESETS) {
      const re = new RegExp(p.pattern, p.flags + 'g');
      expect(p.sample.match(re), p.id).not.toBeNull();
      expect(redosRisk(p.pattern), p.id).toBeNull();
    }
  });
});
