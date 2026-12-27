import { describe, expect, it } from 'vitest';
import { MAX_HANDOFF } from '../handoff/handoff';
import { PastedKind, isLink, onlyNames, readPasted } from './pasted-text';

const held = (text: string) => {
  const p = readPasted(text);
  return p.do === 'hold' ? { kind: p.kind, tools: p.targets.map((t) => t.tool), first: p.targets[0] } : p.do;
};

describe('pasted text', () => {
  it('a known kind is held, with the tool that fits first and every tool once', () => {
    const cases: [PastedKind, string, { tool: string; mode?: string }][] = [
      ['json', '{"a":1}', { tool: 'json' }],
      ['jwt', 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2ln', { tool: 'hash', mode: 'jwt' }],
      ['base64', 'SGVsbG8gV29ybGQ=', { tool: 'hash', mode: 'base64-decode' }],
      ['urlencoded', 'Hello%20World%21', { tool: 'encode', mode: 'url-decode' }],
      ['timestamp', '1700000000', { tool: 'time', mode: 'time' }],
      ['color', '#0066cc', { tool: 'color' }],
      ['cron', '*/5 * * * *', { tool: 'time', mode: 'cron' }],
      ['regex', '/^\\d{3}$/', { tool: 'text', mode: 'regex' }],
      ['csv', 'a;b\n1;2', { tool: 'data' }],
      ['xml', '<a><b>1</b></a>', { tool: 'data' }],
    ];
    for (const [kind, text, first] of cases) {
      const h = held(text);
      expect(h, text).toMatchObject({ kind, first });
      const tools = (h as { tools: string[] }).tools;
      expect(new Set(tools).size, text).toBe(tools.length);
      expect(tools.length).toBeGreaterThan(5);
    }
  });

  it('one web address: a QR code, or encode and decode', () => {
    expect(held('https://example.com/a?b=c')).toEqual({ kind: 'link', tools: ['qr', 'encode'], first: { tool: 'qr' } });
    expect(held(' http://localhost:4200/x \n')).toMatchObject({ kind: 'link' });
    expect(readPasted(' http://localhost:4200/x \n')).toMatchObject({ text: 'http://localhost:4200/x' });
    expect(readPasted(' {"a":1}\n')).toMatchObject({ text: ' {"a":1}\n' });
    // Percent signs do not make it something else, and Decode is the likely wish then.
    const p = readPasted('https://example.com/a%20b');
    expect(p).toEqual({ do: 'hold', text: 'https://example.com/a%20b', kind: 'link', targets: [{ tool: 'qr' }, { tool: 'encode', mode: 'url-decode' }] });
    for (const no of ['example.com', 'ftp://example.com/x', 'javascript:alert(1)', 'https://', 'https://a.example https://b.example', 'see https://a.example', 'data:text/html,x']) expect(isLink(no), no).toBe(false);
  });

  it('long text or several lines: held, with all text tools', () => {
    const tools = ['json', 'yaml', 'data', 'query', 'format', 'types', 'encode', 'hash', 'qr', 'text'];
    expect(held('some words '.repeat(10))).toMatchObject({ kind: null, tools });
    expect(held('first line\nsecond line')).toMatchObject({ kind: null, tools });
    expect(held('https://a.example\nhttps://b.example')).toMatchObject({ kind: null, tools });
  });

  it('short text and an amount go into the box, as does nothing at all', () => {
    for (const s of ['merge pdf', 'merge pdf\r\n', '10 km', '10 km in miles', 'x'.repeat(100), '', ' \n ']) expect(held(s), JSON.stringify(s)).toBe('type');
    expect(held('x'.repeat(101))).not.toBe('type');
  });

  it('says when the text is too long, and holds what is just below that', () => {
    expect(held('a'.repeat(MAX_HANDOFF + 1))).toBe('too-long');
    expect(held('word '.repeat(MAX_HANDOFF / 5))).toMatchObject({ kind: null });
    expect(held('https://a.example/' + 'a'.repeat(MAX_HANDOFF - 50))).not.toBe('too-long');
  });

  it('knows text that is only the names of the files beside it', () => {
    const [a, b] = [{ name: 'report.pdf' }, { name: 'Caf\u00e9.pdf' }];
    expect(onlyNames('report.pdf\n', [a])).toBe(true);
    expect(onlyNames('report.pdf\r\nCafe\u0301.pdf', [a, b])).toBe(true);
    for (const no of ['report', 'report.pdf and more', 'report.pdf\nother.pdf']) expect(onlyNames(no, [a]), no).toBe(false);
    expect(onlyNames('report.pdf', [])).toBe(false);
  });
});
