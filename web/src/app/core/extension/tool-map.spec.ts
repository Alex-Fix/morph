import { describe, expect, it } from 'vitest';
import { TOOLS } from '../tools/tool-registry';
import { SUGGESTED, TEXT_TARGETS, pickerRows, resolveTool, rowName, textToolName } from './tool-map';

const text = { kind: 'text' as const };
const png = { kind: 'image' as const, mime: 'image/png', name: 'a.png' };

describe('resolveTool', () => {
  it('maps the names the extension menu uses to Morph tools', () => {
    expect(resolveTool(text, 'json')).toEqual({ tool: 'json' });
    expect(resolveTool(text, 'base64')).toEqual({ tool: 'hash', mode: 'base64-decode' });
    expect(resolveTool(text, 'jwt')).toEqual({ tool: 'hash', mode: 'jwt' });
    expect(resolveTool(text, 'hash')).toEqual({ tool: 'hash', mode: 'hash' });
    expect(resolveTool(text, 'url')).toEqual({ tool: 'encode' });
    expect(resolveTool(text, 'diff')).toEqual({ tool: 'format' });
    expect(resolveTool(text, 'units')).toEqual({ tool: 'utils', mode: 'units' });
    expect(resolveTool(png, 'bgremove')).toEqual({ tool: 'bgremove' });
    expect(resolveTool(png, 'ocr')).toEqual({ tool: 'photo', mode: 'ocr' });
    expect(resolveTool(png, 'photo')).toEqual({ tool: 'photo' });
    expect(resolveTool(png, 'image')).toEqual({ tool: 'image' });
  });
  it('has a name for every tool and setting that a text can go to, and reads it back', () => {
    expect(resolveTool(text, 'urldecode')).toEqual({ tool: 'encode', mode: 'url-decode' });
    expect(resolveTool(text, 'timestamp')).toEqual({ tool: 'time', mode: 'time' });
    expect(resolveTool(text, 'cron')).toEqual({ tool: 'time', mode: 'cron' });
    expect(resolveTool(text, 'color')).toEqual({ tool: 'color' });
    expect(resolveTool(text, 'regex')).toEqual({ tool: 'text', mode: 'regex' });
    for (const t of [...Object.values(SUGGESTED), ...TEXT_TARGETS]) expect(resolveTool(text, textToolName(t)), textToolName(t)).toEqual(t);
  });
  it('also takes a tool id from the registry when the tool takes this content', () => {
    expect(resolveTool(text, 'yaml')).toEqual({ tool: 'yaml' });
    expect(resolveTool(png, 'datauri')).toEqual({ tool: 'datauri' });
  });
  it('returns null (the picker) for an unknown tool, nothing named, or a tool that cannot take it', () => {
    expect(resolveTool(text, undefined)).toBeNull();
    expect(resolveTool(text, 'nope')).toBeNull();
    expect(resolveTool(text, 'bgremove')).toBeNull();
    expect(resolveTool(text, '__proto__')).toBeNull();
    expect(resolveTool(png, 'json')).toBeNull();
    expect(resolveTool({ kind: 'image', mime: 'image/gif', name: 'a.gif' }, 'bgremove')).toBeNull();
    expect(resolveTool({ kind: 'image', mime: 'image/avif', name: 'a.avif' }, 'image')).toBeNull();
  });
});

describe('SUGGESTED', () => {
  it('names a tool that takes the text for every kind, and has no UUID entry', () => {
    expect(Object.keys(SUGGESTED)).not.toContain('uuid');
    expect(Object.keys(SUGGESTED)).toHaveLength(11);
    for (const t of Object.values(SUGGESTED)) expect(TOOLS.some((x) => x.id === t.tool && x.ready)).toBe(true);
  });
});

describe('pickerRows', () => {
  const ids = (rows: { tool: string; mode?: string }[]) => rows.map((r) => r.tool + (r.mode ? ':' + r.mode : ''));
  it('puts the JSON formatter first for JSON, and the JWT reader first for a JWT, each only once', () => {
    const j = pickerRows({ kind: 'text', text: '{"a":1}' });
    expect(j[0]).toMatchObject({ tool: 'json', hint: 'json' });
    expect(j.filter((r) => r.tool === 'json')).toHaveLength(1);
    const t = pickerRows({ kind: 'text', text: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2ln' });
    expect(t[0]).toMatchObject({ tool: 'hash', mode: 'jwt', hint: 'jwt' });
    expect(t.filter((r) => r.tool === 'hash')).toHaveLength(1);
    expect(pickerRows({ kind: 'text', text: 'plain words' }).some((r) => r.hint)).toBe(false);
  });
  it('puts the suggested tool first for every kind of text, once, with its setting', () => {
    const cases: [string, string][] = [
      ['SGVsbG8sIHdvcmxkISBIZWxsbywgd29ybGQh', 'hash:base64-decode'],
      ['Hello%20World%21', 'encode:url-decode'],
      ['1700000000', 'time:time'],
      ['#0066cc', 'color'],
      ['*/5 * * * *', 'time:cron'],
      ['/^\\d+$/g', 'text:regex'],
      ['a,b,c\n1,2,3', 'data'],
      ['<a><b/></a>', 'data'],
      ['5 km', 'utils:units'],
    ];
    for (const [text, first] of cases) {
      const rows = pickerRows({ kind: 'text', text });
      expect(ids(rows)[0], text).toBe(first);
      expect(rows[0].hint, text).toBeTruthy();
      expect(new Set(ids(rows)).size, text).toBe(rows.length);
      expect(rows.filter((r) => r.hint)).toHaveLength(1);
    }
  });
  it('keeps the regular list when the text looks like nothing', () => {
    expect(ids(pickerRows({ kind: 'text', text: 'just some words' }))).toEqual(ids(TEXT_TARGETS.filter((t) => TOOLS.some((x) => x.id === t.tool && x.ready))));
  });
  it('lists only ready tools, and image tools for an image (with OCR)', () => {
    const ready = new Set(TOOLS.filter((t) => t.ready).map((t) => t.id));
    for (const r of [...pickerRows({ kind: 'text', text: 'x' }), ...pickerRows({ kind: 'image', mime: 'image/png', name: 'a.png' })]) expect(ready.has(r.tool)).toBe(true);
    const rows = ids(pickerRows({ kind: 'image', mime: 'image/png', name: 'a.png' }));
    expect(rows).toEqual(expect.arrayContaining(['image', 'photo', 'photo:ocr', 'bgremove']));
    expect(rows).not.toContain('json');
  });
  it('leaves out the tool the content is already in', () => {
    expect(ids(pickerRows({ kind: 'text', text: '{}' }, { tool: 'json' }))).not.toContain('json');
    const rows = ids(pickerRows({ kind: 'image', mime: 'image/png', name: 'a.png' }, { tool: 'photo', mode: 'ocr' }));
    expect(rows).toContain('photo');
    expect(rows).not.toContain('photo:ocr');
  });
  it('names the OCR row', () => {
    expect(rowName({ tool: 'photo', mode: 'ocr' })).toBe('Image to text (OCR)');
    expect(rowName({ tool: 'json' })).toBe('JSON formatter');
  });
});
