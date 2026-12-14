import { describe, expect, it } from 'vitest';
import { Sel, apply, htmlDocument, stats, titleOf } from './md-edit';

const sel = (text: string, a = text.length, b = a): Sel => ({ text, start: a, end: b });

describe('inline marks', () => {
  it('wraps a selection and selects the inside', () => {
    const r = apply(sel('say hello now', 4, 9), 'bold');
    expect(r.text).toBe('say **hello** now');
    expect(r.text.slice(r.start, r.end)).toBe('hello');
  });
  it('uses a placeholder with no selection', () => {
    const r = apply(sel('x', 1, 1), 'italic');
    expect(r.text).toBe('x*italic text*');
    expect(r.text.slice(r.start, r.end)).toBe('italic text');
  });
  it('takes the marks off again, inside or around the selection', () => {
    expect(apply(sel('a **b** c', 2, 7), 'bold').text).toBe('a b c');
    expect(apply(sel('a **b** c', 4, 5), 'bold').text).toBe('a b c');
  });
  it('keeps spaces outside the marks', () => {
    expect(apply(sel('a b c', 1, 4), 'bold').text).toBe('a **b** c');
  });
  it('code and strike', () => {
    expect(apply(sel('x', 0, 1), 'code').text).toBe('`x`');
    expect(apply(sel('x', 0, 1), 'strike').text).toBe('~~x~~');
  });
  it('makes a link and selects the address', () => {
    const r = apply(sel('see docs here', 4, 8), 'link');
    expect(r.text).toBe('see [docs](https://) here');
    expect(r.text.slice(r.start, r.end)).toBe('https://');
  });
});

describe('line actions', () => {
  it('toggles headings, replacing another level', () => {
    expect(apply(sel('Title', 0, 0), 'h1').text).toBe('# Title');
    expect(apply(sel('# Title', 0, 0), 'h1').text).toBe('Title');
    expect(apply(sel('# Title', 0, 0), 'h2').text).toBe('## Title');
  });
  it('makes and removes lists on every selected line, skipping blank lines', () => {
    const r = apply(sel('a\nb\n\nc', 0, 6), 'ul');
    expect(r.text).toBe('- a\n- b\n\n- c');
    expect(apply(sel(r.text, 0, r.text.length), 'ul').text).toBe('a\nb\n\nc');
  });
  it('numbers ordered lists and switches from a bullet list', () => {
    expect(apply(sel('- a\n- b', 0, 7), 'ol').text).toBe('1. a\n2. b');
  });
  it('makes task lists and quotes', () => {
    expect(apply(sel('a', 0, 1), 'task').text).toBe('- [ ] a');
    expect(apply(sel('a\nb', 0, 3), 'quote').text).toBe('> a\n> b');
    expect(apply(sel('> a', 0, 3), 'quote').text).toBe('a');
  });
  it('acts on the line with the cursor', () => {
    expect(apply(sel('x\nmid\ny', 3, 3), 'quote').text).toBe('x\n> mid\ny');
  });
});

describe('blocks', () => {
  it('fences code', () => {
    const r = apply(sel('a\nlet x', 2, 7), 'codeblock');
    expect(r.text).toBe('a\n```\nlet x\n```\n');
    expect(r.text.slice(r.start, r.end)).toBe('let x');
  });
  it('inserts a rule and a table with spacing', () => {
    expect(apply(sel('text'), 'hr').text).toBe('text\n\n---\n\n');
    const t = apply(sel('text'), 'table');
    expect(t.text.startsWith('text\n\n| Column 1 |')).toBe(true);
    expect(t.text.slice(t.start, t.end)).toBe('Column 1');
  });
});

describe('helpers', () => {
  it('counts', () => expect(stats('a b\nc')).toEqual({ words: 3, chars: 5, lines: 2 }));
  it('finds a title', () => {
    expect(titleOf('intro\n# **My** doc #\nx')).toBe('My doc');
    expect(titleOf('nothing')).toBe('Document');
  });
  it('builds a full page and escapes the title', () => {
    const h = htmlDocument('<p>x</p>', 'a<b');
    expect(h).toContain('<title>a&lt;b</title>');
    expect(h).toContain('<p>x</p>');
  });
});

describe('review fixes', () => {
  it('keeps nested marks apart', () => {
    expect(apply(sel('**bold**', 2, 6), 'italic').text).toBe('***bold***');
    expect(apply(sel('***bold***', 3, 7), 'italic').text).toBe('**bold**');
    expect(apply(sel('***bold***', 3, 7), 'bold').text).toBe('*bold*');
    expect(apply(sel('*a* and *b*', 0, 11), 'italic').text).toBe('**a* and *b**');
  });
  it('acts on an empty first line', () => {
    expect(apply(sel('\nfoo', 0, 0), 'ul').text).toBe('- \nfoo');
    expect(apply(sel('\nfoo', 0, 0), 'h1').text).toBe('# \nfoo');
  });
  it('keeps list indents when toggling', () => {
    expect(apply(sel('  - a', 0, 5), 'ul').text).toBe('  a');
    expect(apply(sel('  a', 0, 3), 'ul').text).toBe('  - a');
  });
  it('separates a table from the next line', () => {
    const t = apply(sel('foo', 0, 0), 'table').text;
    expect(t.endsWith('| Cell | Cell | Cell |\n\nfoo') || t.endsWith('| Cell | Cell | Cell |\nfoo')).toBe(true);
    expect(t).toContain('\n\nfoo');
  });
});
