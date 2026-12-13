// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { clean, markdownToHtml } from './convert';

describe('sanitizing', () => {
  it('removes scripts, handlers, javascript links and form controls', async () => {
    const out = await clean('<p onclick="x()">a</p><script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:alert(1)">l</a><form><input></form><video src="https://t.example/x"></video>');
    expect(out).not.toMatch(/script|onclick|onerror|javascript:|<form|<input|<video|<img/i);
    expect(out).toContain('<p>a</p>');
  });
  it('opens links safely and drops in-page links', async () => {
    const out = await clean('<a href="https://example.com">x</a><a href="#toc">y</a>');
    expect(out).toContain('target="_blank"');
    expect(out).toContain('rel="noopener noreferrer"');
    expect(out).not.toContain('href="#toc"');
  });
  it('renders task lists as symbols', async () => {
    const out = await markdownToHtml('- [x] done\n- [ ] todo');
    expect(out).toContain('☑');
    expect(out).toContain('☐');
    expect(out).not.toContain('<input');
  });
});
