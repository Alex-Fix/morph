import { describe, expect, it } from 'vitest';
import { fitTitle, parseColor, pathOf } from './piano-pdf';

describe('drawing the staff into a PDF', () => {
  it('reads the colors of the browser, and nothing for what cannot be seen', () => {
    expect(parseColor('rgb(255, 0, 51)')).toEqual([1, 0, 0.2]);
    expect(parseColor('rgba(0, 0, 0, 0.5)')).toEqual([0, 0, 0]);
    expect(parseColor('rgba(0, 0, 0, 0)')).toBeNull();
    expect(parseColor('none')).toBeNull();
  });
  it('writes a title that fits, or none when the font lacks a letter', () => {
    const latin = (cp: number) => cp < 0x500 || cp === 0x2026 || cp === 0x5d0;
    const fit = (t: string) => fitTitle(t, latin, (x) => [...x].length, 12);
    expect(fit('Etiuda  nr\u00a03')).toBe('Etiuda nr 3');
    expect(fit('Соната')).toBe('Соната');
    expect(fit('A very long name of a song')).toBe('A very long…');
    for (const none of ['', '  ', '\u200b', 'Song 曲', 'Song 🎹', '\ud83c', '\u05d0\u05d0']) expect(fit(none)).toBe('');
  });
  it('turns every shape of the staff library into a path', () => {
    const make = (html: string) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.innerHTML = html; return s.firstElementChild!; };
    expect(pathOf(make('<path d="M0 0L1 1"/>'))).toBe('M0 0L1 1');
    expect(pathOf(make('<rect x="1" y="2" width="3" height="4"/>'))).toBe('M1 2h3v4h-3Z');
    expect(pathOf(make('<line x1="1" y1="2" x2="3" y2="4"/>'))).toBe('M1 2L3 4');
    expect(pathOf(make('<text>a</text>'))).toBeNull();
  });
});
