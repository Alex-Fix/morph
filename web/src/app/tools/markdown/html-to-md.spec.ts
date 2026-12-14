import { describe, expect, it } from 'vitest';
import { HtmlToMdError, htmlToMarkdown as md } from './html-to-md';

describe('html to markdown', () => {
  it('converts headings, paragraphs and emphasis', () => {
    expect(md('<h1>Title</h1><p>Some <strong>bold</strong>, <em>italic</em> and <del>gone</del> text.</p>')).toBe('# Title\n\nSome **bold**, *italic* and ~~gone~~ text.\n');
  });
  it('moves spaces outside the marks', () => {
    expect(md('<p>a<strong> b </strong>c</p>')).toBe('a **b** c\n');
  });
  it('writes links and images, and drops unsafe addresses', () => {
    expect(md('<p><a href="https://x.dev/a b" title="T">link</a> <img src="i.png" alt="pic"></p>')).toBe('[link](https://x.dev/a%20b "T") ![pic](i.png)\n');
    expect(md('<p><a href="javascript:alert(1)">bad</a></p>')).toBe('bad\n');
  });
  it('writes lists, ordered lists and nested lists', () => {
    expect(md('<ul><li>a</li><li>b<ul><li>c</li></ul></li></ul>')).toBe('- a\n- b\n  - c\n');
    expect(md('<ol start="3"><li>x</li><li>y</li></ol>')).toBe('3. x\n4. y\n');
    expect(md('<ul><li>a</li></ul>', { bullet: '*' })).toBe('* a\n');
  });
  it('writes task lists', () => {
    expect(md('<ul><li><input type="checkbox" checked> done</li><li><input type="checkbox"> todo</li></ul>')).toBe('- [x] done\n- [ ] todo\n');
  });
  it('writes code, inline and fenced with a language', () => {
    expect(md('<p>use <code>a`b</code></p>')).toBe('use ``a`b``\n');
    expect(md('<pre><code class="language-js">let a = 1;\nlet b = "```";\n</code></pre>')).toBe('````js\nlet a = 1;\nlet b = "```";\n````\n');
  });
  it('writes block quotes and rules', () => {
    expect(md('<blockquote><p>q1</p><p>q2</p></blockquote><hr>')).toBe('> q1\n>\n> q2\n\n---\n');
  });
  it('writes tables with alignment and escaped pipes', () => {
    const out = md('<table><thead><tr><th align="right">A</th><th>B</th></tr></thead><tbody><tr><td>1</td><td>x|y</td></tr></tbody></table>');
    expect(out).toBe('| A | B |\n| ---: | --- |\n| 1 | x\\|y |\n');
  });
  it('keeps line breaks', () => {
    expect(md('<p>a<br>b</p>')).toBe('a  \nb\n');
  });
  it('escapes Markdown characters in text and lines that look like syntax', () => {
    expect(md('<p>2 * 3 = [six] _x_</p>')).toBe('2 \\* 3 = \\[six\\] \\_x\\_\n');
    expect(md('<p># not a heading</p><p>1. not a list</p>')).toBe('\\# not a heading\n\n1\\. not a list\n');
  });
  it('ignores scripts, styles and forms', () => {
    expect(md('<style>p{}</style><script>alert(1)</script><p>ok</p><form><input value=x></form>')).toBe('ok\n');
  });
  it('handles loose text, divs and empty input', () => {
    expect(md('hello <div>world</div>')).toBe('hello\n\nworld\n');
    expect(md('')).toBe('');
    expect(md('   ')).toBe('');
  });
  it('rejects huge input', () => {
    expect(() => md('x'.repeat(1_000_001))).toThrow(HtmlToMdError);
  });
});

describe('review fixes', () => {
  it('keeps the structure inside an inline wrapper (Google Docs paste)', () => {
    const out = md('<b style="font-weight:normal"><h1>T</h1><p>Hello</p><ul><li>a</li></ul></b>');
    expect(out).toBe('# T\n\nHello\n\n- a\n');
  });
  it('keeps content inside a form and joins neighbouring emphasis', () => {
    expect(md('<form><p>in form</p></form>')).toBe('in form\n');
    expect(md('<p><b>a</b><b>b</b></p>')).toBe('**ab**\n');
  });
  it('escapes rules, entities and heading hashes', () => {
    expect(md('<p>---</p>')).toBe('\\---\n');
    expect(md('<p>&amp;amp; x</p>')).toBe('\\&amp; x\n');
    expect(md('<h2>C #</h2>')).toBe('## C \\#\n');
  });
  it('handles colspan and captions', () => {
    const out = md('<table><caption>Cap</caption><tr><th colspan="2">AB</th><th>C</th></tr><tr><td>1</td><td>2</td><td>3</td></tr></table>');
    expect(out).toBe('**Cap**\n\n| AB |  | C |\n| --- | --- | --- |\n| 1 | 2 | 3 |\n');
  });
  it('starts a list at 1 when start is empty, and drops unsafe or junk URLs', () => {
    expect(md('<ol start=""><li>x</li></ol>')).toBe('1. x\n');
    expect(md('<a href="jav&#9;ascript:alert(1)">x</a>')).toBe('x\n');
    expect(md('<img src="data:image/gif;base64,AAAA" alt="a">')).toBe('![a](data:image/gif;base64,AAAA)\n');
    expect(md('<img src="data:text/html,x">')).toBe('');
  });
  it('returns nothing for HTML with no content', () => {
    expect(md('<script>x()</script>')).toBe('');
  });
  it('handles very many table rows without throwing', () => {
    expect(md('<table>' + '<tr><td>x</td></tr>'.repeat(30000) + '</table>').length).toBeGreaterThan(1000);
  });
  it('refuses absurd nesting instead of freezing', () => {
    expect(() => md('<ul><li>'.repeat(300) + 'x')).toThrow(HtmlToMdError);
    expect(() => md('<blockquote>'.repeat(300) + 'x')).toThrow(/nested too deeply/);
  });
});
