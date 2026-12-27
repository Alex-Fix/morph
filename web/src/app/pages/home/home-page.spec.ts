import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HELP } from '../../core/help/help-data';
import { LANGS, Lang } from '../../core/i18n/i18n';
import { I18n } from '../../core/i18n/i18n.service';
import { DICTS } from '../../core/i18n/test-dicts';
import { GetExtension } from '../../core/extension/get-extension';
import { PHONE_QUERY } from '../../core/layout/phone-layout';
import { search } from '../../core/palette/palette-items';
import { buildIndex } from '../../core/search/search';
import { FAVORITES_KEY, RECENT_KEY } from '../../core/tools/tool-prefs';
import { TOOLS, TOOLS_BY_GROUP } from '../../core/tools/tool-registry';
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

describe('tool groups', () => {
  it.each(['en', 'de', 'uk'] as const)('%s: the cards stand under the group headings, and search results in one list', async (code) => {
    const { el, type } = await open(code);
    const tr = code === 'en' ? (s: string) => s : t(code);
    const groups = () => Array.from(el.querySelectorAll('.tools .group'), (g) => ({
      name: el.querySelector(`#${g.getAttribute('aria-labelledby')}`)!.textContent,
      tools: Array.from(g.querySelectorAll('a.card'), (a) => a.getAttribute('href')),
    }));
    const all = TOOLS_BY_GROUP.map((g) => ({ name: tr(g.name), tools: g.tools.map((x) => `/${x.id}`) }));
    expect(groups()).toEqual(all);
    expect(el.querySelectorAll('.tools h3').length).toBe(all.length);
    await type('pdf');
    expect(groups()).toEqual([]);
    expect(el.querySelectorAll('.tools .grid').length).toBe(1);
    await type('');
    expect(groups()).toEqual(all);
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

describe('help of the PDF and photo tools', () => {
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

describe('order of the page', () => {
  /** A window whose phone query can change, as when a phone or a window is resized. */
  function screen(phone: boolean) {
    const query = Object.assign(new EventTarget(), { matches: phone });
    vi.stubGlobal('matchMedia', (q: string) => (q === PHONE_QUERY ? query : Object.assign(new EventTarget(), { matches: false })));
    return (next: boolean) => { query.matches = next; query.dispatchEvent(new Event('change')); };
  }
  const parts = (el: HTMLElement) =>
    Array.from(el.querySelectorAll('.lead, .about, .chips, input.search, app-file-drop:not([hidden]), .tip, .tools, app-stats-toggle'), (e) => (e.tagName === 'APP-FILE-DROP' ? 'file' : e.classList[0] ?? e.tagName.toLowerCase()));
  const tip = (presence: 'absent' | 'unknown') => TestBed.overrideProvider(GetExtension, { useValue: { presence: () => presence, tip: () => presence === 'absent', dismiss: () => undefined } });

  afterEach(() => vi.unstubAllGlobals());

  it('phone: search and the file button come right after the lead, the info cards after the tools', async () => {
    screen(true);
    tip('unknown');
    const { el } = await open('en');
    expect(parts(el)).toEqual(['lead', 'search', 'file', 'tools', 'about', 'app-stats-toggle']);
  });

  it.each([true, false])('search and the file button stand above stored favorites and recents, and a search leaves only its results (phone: %s)', async (phone) => {
    localStorage.setItem(FAVORITES_KEY, '["pdf"]');
    localStorage.setItem(RECENT_KEY, '["json","csv"]');
    screen(phone);
    tip('unknown');
    const { el, type } = await open('en');
    const all = ['lead', 'search', 'file', 'chips', 'chips', ...(phone ? ['tools', 'about'] : ['about', 'tools']), 'app-stats-toggle'];
    expect(parts(el)).toEqual(all);
    expect(Array.from(el.querySelectorAll('.chips'), (c) => Array.from(c.querySelectorAll('a'), (a) => a.getAttribute('href')))).toEqual([['/pdf'], ['/json', '/csv']]);
    await type('pdf');
    expect(parts(el)).toEqual(['search', 'tools']);
    await type('');
    expect(parts(el)).toEqual(all);
  });

  it('desktop: the info cards stay above the tools', async () => {
    screen(false);
    tip('unknown');
    const { el } = await open('en');
    expect(parts(el)).toEqual(['lead', 'search', 'file', 'about', 'tools', 'app-stats-toggle']);
    expect(el.querySelector('.lead a')).toBeNull();
  });

  it.each([true, false])('the extension tip sits right above the tools and steps aside while searching (phone: %s)', async (phone) => {
    screen(phone);
    tip('absent');
    const { el, type } = await open('en');
    const order = parts(el);
    expect(order.slice(order.indexOf('search'), order.indexOf('tools') + 1)).toEqual(['search', 'file', ...(phone ? [] : ['about']), 'tip', 'tools']);
    const host = el.querySelector<HTMLElement>('app-extension-tip')!;
    expect(host.style.display).toBe('');
    await type('pdf');
    expect(host.style.display).toBe('none');
    await type('');
    expect(host.style.display).toBe('');
  });

  it('the extension tip has a name but no heading, so the group headings follow "All tools"', async () => {
    screen(false);
    tip('absent');
    const { el } = await open('en');
    const tile = el.querySelector('app-extension-tip section')!;
    expect(el.querySelector(`#${tile.getAttribute('aria-labelledby')}`)!.textContent).toBe('Get the Morph extension');
    expect(Array.from(el.querySelectorAll('h1, h2, h3, h4'), (h) => `${h.tagName} ${h.textContent}`)).toEqual(['H1 Morph', 'H2 All tools', ...TOOLS_BY_GROUP.map((g) => `H3 ${g.name}`)]);
  });

  it('follows a resize, with one set of info cards', async () => {
    const resize = screen(false);
    tip('unknown');
    const { el, show } = await open('en');
    resize(true);
    await show('en');
    expect(parts(el)).toEqual(['lead', 'search', 'file', 'tools', 'about', 'app-stats-toggle']);
    resize(false);
    await show('en');
    expect(parts(el)).toEqual(['lead', 'search', 'file', 'about', 'tools', 'app-stats-toggle']);
  });

  it.each(LANGS.map((l) => l.id))('%s: phone: the lead ends with a translated Privacy link', async (code) => {
    screen(true);
    const { el } = await open(code);
    const link = el.querySelector<HTMLAnchorElement>('.lead a')!;
    expect(link.getAttribute('href')).toBe('/privacy');
    expect(link.textContent).toBe(code === 'en' ? 'Privacy' : DICTS[code]!['Privacy']);
    expect(el.querySelector('.lead')!.textContent).toMatch(/\S \S+$/);
  });
});
