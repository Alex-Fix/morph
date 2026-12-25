import { describe, expect, it } from 'vitest';
import { parseColor, pathOf } from './piano-pdf';

describe('drawing the staff into a PDF', () => {
  it('reads the colors of the browser, and nothing for what cannot be seen', () => {
    expect(parseColor('rgb(255, 0, 51)')).toEqual([1, 0, 0.2]);
    expect(parseColor('rgba(0, 0, 0, 0.5)')).toEqual([0, 0, 0]);
    expect(parseColor('rgba(0, 0, 0, 0)')).toBeNull();
    expect(parseColor('none')).toBeNull();
  });
  it('turns every shape of the staff library into a path', () => {
    const make = (html: string) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.innerHTML = html; return s.firstElementChild!; };
    expect(pathOf(make('<path d="M0 0L1 1"/>'))).toBe('M0 0L1 1');
    expect(pathOf(make('<rect x="1" y="2" width="3" height="4"/>'))).toBe('M1 2h3v4h-3Z');
    expect(pathOf(make('<line x1="1" y1="2" x2="3" y2="4"/>'))).toBe('M1 2L3 4');
    expect(pathOf(make('<text>a</text>'))).toBeNull();
  });
});
