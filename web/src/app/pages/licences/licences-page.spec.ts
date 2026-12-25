import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { LICENSED_PARTS, LicencesPage } from './licences-page';

const render = () => {
  const f = TestBed.createComponent(LicencesPage);
  f.detectChanges();
  return f.nativeElement as HTMLElement;
};

describe('licences page', () => {
  it('names FFmpeg first, with its licence, no warranty, the text and the source', () => {
    const card = render().querySelector('section')!;
    expect(card.textContent).toContain('GNU GPL, version 2 or later');
    expect(card.textContent).toContain('no warranty');
    const links = [...card.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(links[0]).toMatch(/^\/ffmpeg\/[^/]+\/NOTICE\.txt$/);
    expect(links[1]).toBe('/licences/ffmpeg-source.txt');
  });

  it('lists every other part once with two links that say what they are for', () => {
    const rows = [...render().querySelectorAll('li')];
    expect(rows.length).toBe(LICENSED_PARTS.length - 1);
    for (const p of LICENSED_PARTS.filter((x) => x.id !== 'ffmpeg')) {
      const row = rows.find((r) => r.querySelector('a')!.getAttribute('href') === p.text && r.textContent!.includes(p.name))!;
      expect(row.textContent, p.id).toContain(p.licence);
      const names = [...row.querySelectorAll('a')].map((a) => a.textContent);
      expect(names[0]).toContain(`Licence text: ${p.name}`);
      expect(names[1]).toContain(`Source code: ${p.name}`);
    }
  });

  it('takes every licence text from this site', () => {
    for (const p of LICENSED_PARTS) expect(p.text).toMatch(/^\/[a-z-]+\/.*\.txt$/);
    expect(render().querySelector('a[href="/licences/third-party.txt"]')).not.toBeNull();
  });

  it('opens links in a new tab without giving that page access to this one', () => {
    for (const a of render().querySelectorAll('a')) {
      expect(a.target).toBe('_blank');
      expect(a.rel).toContain('noopener');
    }
  });
});
