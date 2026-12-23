import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HELP } from '../../core/help/help-data';
import { LANGS, Lang } from '../../core/i18n/i18n';
import { I18n } from '../../core/i18n/i18n.service';
import { DICTS } from '../../core/i18n/test-dicts';
import { search } from '../../core/palette/palette-items';
import { buildIndex } from '../../core/search/search';
import { TOOLS } from '../../core/tools/tool-registry';
import { HomePage } from './home-page';

const CODES = LANGS.map((l) => l.id).filter((l): l is Exclude<Lang, 'en'> => l !== 'en');
const t = (code: Exclude<Lang, 'en'>) => (text: string) => DICTS[code]![text] ?? text;

async function open(lang: Lang) {
  const f = TestBed.createComponent(HomePage);
  const i18n = TestBed.inject(I18n);
  const el = f.nativeElement as HTMLElement;
  const show = async (l: Lang) => {
    i18n.set(l);
    await vi.waitFor(() => expect(i18n.shown()).toBe(l));
    await f.whenStable();
  };
  const type = async (q: string) => {
    const input = el.querySelector<HTMLInputElement>('input.search')!;
    input.value = q;
    input.dispatchEvent(new Event('input'));
    await f.whenStable();
  };
  const hrefs = () => Array.from(el.querySelectorAll('.grid a.card'), (a) => a.getAttribute('href'));
  await f.whenStable();
  await show(lang);
  return { el, show, type, hrefs };
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
});

describe('home cards in every language', () => {
  it.each(CODES)('%s: every card shows the translated description', async (code) => {
    const { el } = await open(code);
    const shown = Array.from(el.querySelectorAll('.grid .desc'), (d) => d.textContent!.trim());
    expect(shown).toEqual(TOOLS.map((x) => t(code)(x.description)));
    expect(shown.filter((s, i) => s === TOOLS[i].description)).toEqual([]);
    expect(el.querySelectorAll('.grid [lang="en"]').length).toBe(0);
  });

  it('follows a language change and goes back to English', async () => {
    const { el, show } = await open('de');
    const first = () => el.querySelector('.grid .desc')!.textContent!.trim();
    expect(first()).toBe(t('de')(TOOLS[0].description));
    await show('pl');
    expect(first()).toBe(t('pl')(TOOLS[0].description));
    await show('en');
    expect(first()).toBe(TOOLS[0].description);
  });
});

describe('search by translated words', () => {
  it.each(CODES)('%s: the home box and the palette find each tool by its translated description', async (code) => {
    const { type, hrefs } = await open(code);
    const index = buildIndex(t(code));
    for (const tool of TOOLS.filter((x) => x.ready)) {
      const q = t(code)(tool.description);
      await type(`  ${q}  `);
      expect(hrefs(), tool.id).toContain(`/${tool.id}`);
      expect(search(index, q, { recent: [], favorites: [] }).map((i) => i.id), tool.id).toContain(`tool:${tool.id}`);
    }
  });

  it('still finds by English words, and drops translated matches after switching to English', async () => {
    const { type, hrefs, show } = await open('de');
    await type('Stopp-Taste');
    expect(hrefs()).toEqual(['/javascript', '/csharp', '/python']);
    await show('en');
    expect(hrefs()).toEqual([]);
    await type('Stop button');
    expect(hrefs()).toEqual(['/javascript', '/csharp', '/python']);
    await show('de');
    expect(hrefs()).toEqual(['/javascript', '/csharp', '/python']);
  });

  it('shows the translated "no match" line for unknown and very long input, and all cards when cleared', async () => {
    const { el, type, hrefs } = await open('uk');
    for (const q of ['zzzzqqq', 'x'.repeat(100_000), '<img src=x onerror=alert(1)>']) {
      await type(q);
      expect(hrefs()).toEqual([]);
      expect(el.querySelector('.grid .none')!.textContent).toContain(q.slice(0, 20));
      expect(el.querySelector('.grid img')).toBeNull();
    }
    await type('   ');
    expect(hrefs().length).toBe(TOOLS.filter((x) => x.ready).length);
  });
});

describe('PDF and Image toolkit help', () => {
  // The first step tells the reader which button to press, so it has to use the words on the buttons.
  const modes = {
    pdf: ['Merge', 'Split', 'Pages', 'Arrange', 'Compress', 'Sign', 'Redact', 'Fill form', 'Text & images'],
    photo: ['Resize & compress', 'Remove metadata', 'Images to PDF', 'Image to text (OCR)'],
  };

  it.each(['en', ...CODES] as const)('%s: step 1 names every mode as the buttons do', (code) => {
    const tr = code === 'en' ? (s: string) => s : t(code);
    for (const [tool, labels] of Object.entries(modes)) {
      const step = tr(HELP[tool].steps[0]).toLocaleLowerCase(code);
      expect(labels.map(tr).filter((l) => !step.includes(l.toLocaleLowerCase(code))), tool).toEqual([]);
    }
  });
});
