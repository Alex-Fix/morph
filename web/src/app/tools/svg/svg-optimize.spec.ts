// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { DEFAULT_SVG_OPTIONS, optimizeSvg, percentSaved, roundNumbers, roundPath } from './svg-optimize';

const O = DEFAULT_SVG_OPTIONS;

describe('roundNumbers', () => {
  it('rounds and trims zeros', () => {
    expect(roundNumbers('M10.123456 20.5000L-3.9999 0.00001', 2)).toBe('M10.12 20.5L-4 0');
  });
  it('keeps exponents and avoids -0', () => {
    expect(roundNumbers('-0.0001', 2)).toBe('0');
    expect(roundNumbers('1e-3', 4)).toBe('0.001');
  });
});

describe('roundPath', () => {
  it('keeps arc flags apart from the numbers after them', () => {
    expect(roundPath('M0 0a1 1 0 0150 5', 2)).toBe('M0 0a1 1 0 0 1 50 5');
    expect(roundPath('a1.5555 1 0 10.00004 5', 2)).toBe('a1.56 1 0 1 0 0 5');
    expect(roundPath('M1.234 5.678A2.5 2.5 0 1,0 10.123 20.456z', 1)).toBe('M1.2 5.7A2.5 2.5 0 1 0 10.1 20.5z');
  });
  it('leaves a broken arc alone', () => {
    expect(roundPath('a1 1 0 2', 2)).toBe('a1 1 0 2');
  });
});

describe('optimizeSvg safety and accuracy', () => {
  const S = (inner: string) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">${inner}</svg>`;
  it('strips obfuscated javascript links and SMIL href setters', () => {
    expect(optimizeSvg(S('<a href="jav&#x9;ascript:alert(1)"><rect width="1" height="1"/></a>'), O).text).not.toMatch(/ascript/);
    expect(optimizeSvg(S('<a xmlns:x="http://www.w3.org/1999/xlink" x:href="javascript:alert(1)"><rect width="1" height="1"/></a>'), O).text).not.toMatch(/javascript/);
    expect(optimizeSvg(S('<a><set attributeName="href" to="javascript:alert(1)"/><rect width="1" height="1"/></a>'), O).text).not.toMatch(/javascript|<set/);
    expect(optimizeSvg(S('<a href="data:text/html,x"><rect width="1" height="1"/></a>'), O).text).not.toContain('data:');
  });
  it('keeps ids used by aria and animation timing', () => {
    const r = optimizeSvg(S('<title id="t">T</title><g aria-labelledby="t"><rect id="b" width="1" height="1"/><animate begin="b.click" attributeName="x" to="1"/></g>'), O).text;
    expect(r).toContain('id="t"');
    expect(r).toContain('id="b"');
  });
  it('keeps opacity precise and prefixed SVG elements', () => {
    expect(optimizeSvg(S('<rect width="1" height="1" opacity="0.5"/>'), { ...O, precision: 0 }).text).toContain('opacity="0.5"');
    expect(optimizeSvg('<svg xmlns="http://www.w3.org/2000/svg" xmlns:dc="http://www.w3.org/2000/svg"><dc:rect width="1" height="1"/></svg>', O).text).toContain('rect');
  });
  it('rejects entity definitions', () => {
    expect(() => optimizeSvg('<!DOCTYPE svg [<!ENTITY a "b">]><svg xmlns="http://www.w3.org/2000/svg">&a;</svg>', O)).toThrow(/entities/);
  });
});

describe('optimizeSvg', () => {
  const sample = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Generator: Illustrator -->
<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd" width="100.000" height="50.00" viewBox="0 0 100 50">
  <metadata>junk</metadata>
  <sodipodi:namedview id="base" />
  <defs></defs>
  <g></g>
  <path id="p1" inkscape:label="x" d="M10.123456 20.987654L30.5 40.5" fill="red"/>
  <circle id="c" cx="5.55555" cy="5" r="2" onclick="alert(1)"/>
  <use href="#c"/>
</svg>`;

  it('shrinks the file and removes junk', () => {
    const r = optimizeSvg(sample, O);
    expect(r.outputBytes).toBeLessThan(r.inputBytes);
    expect(percentSaved(r)).toBeGreaterThan(30);
    expect(r.text).not.toMatch(/metadata|inkscape|sodipodi|<!--|<g|<defs|onclick/);
    expect(r.text).toContain('d="M10.123 20.988L30.5 40.5"');
    expect(r.text).toContain('width="100"');
    expect(r.text).toContain('viewBox="0 0 100 50"');
  });
  it('keeps ids that are used and drops the others', () => {
    const r = optimizeSvg(sample, O);
    expect(r.text).toContain('id="c"');
    expect(r.text).not.toContain('id="p1"');
    expect(optimizeSvg(sample, { ...O, removeUnusedIds: false }).text).toContain('id="p1"');
  });
  it('removes scripts and javascript links, or keeps them when asked', () => {
    const s = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><a href="javascript:alert(1)"><rect width="1" height="1"/></a></svg>';
    const safe = optimizeSvg(s, O).text;
    expect(safe).not.toMatch(/script|javascript/);
    expect(optimizeSvg(s, { ...O, removeScripts: false }).text).toContain('<script>');
  });
  it('keeps titles unless asked, and keeps text spacing', () => {
    const s = '<svg xmlns="http://www.w3.org/2000/svg"><title>Logo</title><text>a  <tspan> b</tspan></text></svg>';
    expect(optimizeSvg(s, O).text).toContain('<title>Logo</title>');
    expect(optimizeSvg(s, { ...O, removeTitles: true }).text).not.toContain('<title>');
    expect(optimizeSvg(s, O).text).toContain('a  <tspan> b</tspan>');
  });
  it('keeps ids when a style element could use them', () => {
    const s = '<svg xmlns="http://www.w3.org/2000/svg"><style>#a{fill:red}</style><rect id="a" width="1" height="1"/></svg>';
    expect(optimizeSvg(s, O).text).toContain('id="a"');
  });
  it('rejects empty, huge and invalid input with plain messages', () => {
    expect(() => optimizeSvg('  ', O)).toThrow(/Paste or choose/);
    expect(() => optimizeSvg('<svg><g></svg>', O)).toThrow(/not a valid SVG/);
    expect(() => optimizeSvg('<html></html>', O)).toThrow(/not a valid SVG/);
    expect(() => optimizeSvg('<svg xmlns="http://www.w3.org/2000/svg">' + ' '.repeat(2 * 1024 * 1024 + 10) + '</svg>', O)).toThrow(/too large/);
  });
});
