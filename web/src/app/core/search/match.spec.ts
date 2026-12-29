import { describe, expect, it } from 'vitest';
import type { Lang } from '../i18n/i18n';
import { DICTS } from '../i18n/test-dicts';
import { TOOLS } from '../tools/tool-registry';
import { JOBS } from './jobs';
import { Places, everyWordFits, inOrder, fold, match, matchWord, queryWords, rankAll, split } from './match';
import { Habits, MAX_JOBS, buildIndex, find, fitsFully } from './search';
import { PHRASES } from './test-phrases';

const NONE: Habits = { recent: [], favorites: [] };
const cache = new Map<Lang, ReturnType<typeof buildIndex>>();
const index = (lang: Lang) => {
  if (!cache.has(lang)) cache.set(lang, buildIndex((x) => DICTS[lang]?.[x] ?? x));
  return cache.get(lang)!;
};
const run = (lang: Lang, q: string, habits = NONE) => find(index(lang), q, habits);
const jobs = (q: string, lang: Lang = 'en') => run(lang, q).jobs.map((j) => j.id);
const tools = (q: string, lang: Lang = 'en', habits = NONE) => run(lang, q, habits).tools.map((t) => t.id);
/** One place per argument, each a single text. */
const at = (...texts: string[]): Places => [0, 1, 2, 3].map((i) => (texts[i] ? [split(texts[i])] : [])) as unknown as Places;

describe('phrases', () => {
  it.each(PHRASES)('%s: "%s" gives %s first', (lang, phrase, first) => {
    const r = run(lang, phrase);
    if (first.startsWith('tool:')) {
      expect(r.jobs.map((j) => j.id)).toEqual([]);
      expect(r.tools[0]?.id).toBe(first.slice(5));
    } else {
      expect(r.jobs[0]?.id).toBe(first);
      for (const j of r.jobs) expect(r.tools.map((t) => t.id)).toContain(j.tool);
    }
    expect(r.jobs.length).toBeLessThanOrEqual(MAX_JOBS);
    expect(new Set(r.tools).size).toBe(r.tools.length);
  });
});

describe('fold and split', () => {
  it('ignores case, accents and special letters', () => {
    expect(fold('ŁÓDŹ')).toBe('lodz');
    expect(fold('Größe')).toBe('grosse');
    expect(fold('İMZALA')).toBe('imzala');
    expect(fold('ımzala IMZALA')).toBe('imzala imzala');
    expect(fold('Œuvre Æ Ø')).toBe('oeuvre ae o');
    expect(fold('e\u0301')).toBe(fold('é'));
  });
  it('treats every apostrophe the same', () => {
    for (const a of ["'", '’', '‘', 'ʼ', '`']) {
      expect(split(`l${a}image`)).toEqual(['l', 'image']);
      expect(split(`об${a}єднати`)).toEqual(split('обєднати'));
    }
  });
  it('reads PDF, Word and iPhone in Cyrillic letters', () => {
    expect(split('ПДФ у ворді, пдфи, айфон')).toEqual(['pdf', 'у', 'word', 'pdf', 'iphone']);
  });
  it('splits at everything that is not a letter or digit', () => {
    expect(split('  .xlsx, TAR.GZ & (OCR) ')).toEqual(['xlsx', 'tar', 'gz', 'ocr']);
    expect(split('⇄ {} --')).toEqual([]);
  });
});

describe('query words', () => {
  const filler = new Set(['how', 'to', 'a']);
  it('drops filler and repeats, but keeps filler when there is nothing else', () => {
    expect(queryWords('How to sign a PDF pdf', filler)).toEqual(['sign', 'pdf']);
    expect(queryWords('how to', filler)).toEqual(['how', 'to']);
  });
  it('cuts long queries', () => expect(queryWords('x'.repeat(100_000), filler)).toEqual(['x'.repeat(100)]));
});

describe('matching', () => {
  it('matches word starts, and long words without their last two letters', () => {
    expect(matchWord('comp', 'compress')).toBe(0);
    expect(matchWord('press', 'compress')).toBe(-1);
    expect(matchWord('images', 'image')).toBe(1);
    expect(matchWord('video', 'vid')).toBe(-1);
  });
  it('matches the plural of a short word, and nothing longer', () => {
    expect(matchWord('pdfs', 'pdf')).toBe(1);
    expect(matchWord('jpgs', 'jpg')).toBe(1);
    expect(matchWord('pdfs', 'pdfa')).toBe(-1);
    expect(matchWord('css', 'cs')).toBe(-1);
    expect(matchWord('pdfx', 'pdf')).toBe(-1);
  });
  it('allows one miss from three words on', () => {
    const p = at('sign pdf');
    expect(match(['sign', 'zzz'], p)).toBeNull();
    expect(match(['sign', 'pdf', 'zzz'], p)?.misses).toBe(1);
    expect(match(['sign', 'zzz', 'yyy'], p)).toBeNull();
  });
  it('ranks by the weakest place, and exact before inexact', () => {
    const list = [{ id: 'desc', places: at('', '', '', 'image') }, { id: 'words', places: at('', '', 'image') }, { id: 'near', places: at('', 'imagine') }, { id: 'name', places: at('', 'images') }, { id: 'label', places: at('images') }];
    expect(rankAll(['images'], list).map((h) => h.item.id)).toEqual(['label', 'name', 'near', 'words', 'desc']);
    expect(match(['sign', 'pdf'], at('pdf', '', 'sign'))?.rank).toBe(4);
  });
  it('puts entries without a miss first, whatever their place', () => {
    const list = [{ id: 'miss', places: at('a b') }, { id: 'all', places: at('', '', '', 'a b c') }];
    expect(rankAll(['a', 'b', 'c'], list).map((h) => h.item.id)).toEqual(['all', 'miss']);
  });
  it('counts the words in typed order', () => {
    expect(inOrder(['word', 'pdf'], split('turn a word file into pdf'))).toBe(2);
    expect(inOrder(['word', 'pdf'], split('pdf without word'))).toBe(1);
  });
  it('breaks ties by typed order, then by the boost, then by list order', () => {
    const list = [{ id: 1, places: at('b a') }, { id: 2, places: at('a b') }, { id: 3, places: at('a b') }];
    expect(rankAll(['a', 'b'], list).map((h) => h.item.id)).toEqual([2, 3, 1]);
    // A tool that is called like a query word goes before one that only describes all of them.
    expect(rankAll(['video', 'convert'], [{ id: 'audio', places: at('audio', '', '', 'video convert') }, { id: 'video', places: at('video', '', '', 'convert') }]).map((h) => h.item.id)).toEqual(['video', 'audio']);
    expect(rankAll(['a', 'b'], list, (e) => e.id).map((h) => h.item.id)).toEqual([3, 2, 1]);
  });
});

describe('find', () => {
  it('gives nothing for an empty, symbol-only or unknown query', () => {
    for (const q of ['', '   ', '⇄ {}', 'zzzzqqq', 'x'.repeat(100_000), '<img src=x onerror=alert(1)>']) expect(run('en', q), q.slice(0, 20)).toEqual({ jobs: [], tools: [] });
  });
  it('shows no job link for the name of a tool, in any language', () => {
    for (const lang of Object.keys(DICTS) as Lang[]) {
      for (const t of TOOLS) {
        const name = DICTS[lang]?.[t.name] ?? t.name;
        expect(jobs(name, lang), `${lang}: ${name}`).toEqual([]);
        expect(tools(name, lang), `${lang}: ${name}`).toContain(t.id);
      }
    }
  });
  // The names before #227 (docs/design/2026-12-23-tool-names-and-groups.md). Not first for "Text tools": those words also fit the jobs of "PDF tools".
  it.each([
    ['Image toolkit', 'photo'], ['Image converter', 'image'], ['Image editor', 'imgedit'], ['Background remover', 'bgremove'],
    ['Batch image converter', 'batch'], ['SVG optimizer', 'svg'], ['Document converters', 'docs'], ['Spreadsheet', 'sheet'],
    ['CSV viewer and editor', 'csv'], ['Archives', 'archive'], ['Video converter', 'video'], ['Audio converter', 'audio'],
    ['Subtitles', 'subtitles'], ['Everyday utilities', 'utils'], ['QR code', 'qr'], ['Text tools', 'text'],
    ['Crypto helpers', 'crypto'], ['Data converter', 'data'], ['YAML ⇄ JSON', 'yaml'], ['Formatters & JSON diff', 'format'],
    ['JSON to types', 'types'], ['Encode & decode', 'encode'], ['Time & cron', 'time'], ['UUID & ULID', 'ids'],
    ['JWT, cron & mock data', 'gen'], ['Color', 'color'], ['Base64 image (data URI)', 'datauri'], ['SQLite', 'sqlite'],
  ] as const)('still finds a tool by its earlier English name: %s', (name, id) => {
    expect(tools(name).slice(0, id === 'text' ? 2 : 1)).toContain(id);
  });
  it('leads from the text of every job link to that job, in any language: no tool name hides it', () => {
    for (const lang of Object.keys(DICTS) as Lang[]) {
      for (const j of JOBS) {
        const label = DICTS[lang]?.[j.label] ?? j.label;
        const found = run(lang, label);
        // The one exception: "Convert units" may give the tool "Unit converter" itself, because the units are its first tab.
        if (j.id === 'utils-units' && !found.jobs.length) expect(found.tools[0].id, `${lang}: ${label}`).toBe('utils');
        else expect(found.jobs[0]?.id, `${lang}: ${label}`).toBe(j.id);
      }
    }
  });
  it('shows both directions, the right one first', () => {
    expect(jobs('word to pdf')).toEqual(['docs-word-pdf', 'gap-pdf-word']);
    expect(jobs('pdf to word')).toEqual(['gap-pdf-word', 'docs-word-pdf']);
    expect(jobs('csv to excel')).toEqual(['sheet-excel', 'sheet-csv']);
    expect(jobs('excel to csv')).toEqual(['sheet-csv', 'sheet-excel']);
  });
  it('hides a "cannot do" job when a real job on the same tab fits', () => {
    for (const q of ['pdf to text', 'word to html', 'trim', 'word']) expect(jobs(q).filter((id) => id.startsWith('gap-')), q).toEqual([]);
  });
  it('shows no job with a missing word when a tool or another job has them all', () => {
    expect(jobs('convert jpg to png')).toEqual([]);
    expect(jobs('sign pdf contract')).toEqual(['pdf-sign']);
    expect(jobs('sign pdf quickly')[0]).toBe('pdf-sign');
  });
  it('finds part of a tool name, after the better matches', () => {
    expect(tools('matter')).toEqual(['json', 'format']);
    expect(tools('mat')).toEqual([]);
    expect(tools('rechner', 'de')).toContain('utils');
  });
  it('orders equal tools by recent and favorite ones', () => {
    const plain = tools('compress');
    const last = plain.at(-1)!;
    expect(tools('compress', 'en', { recent: [last], favorites: [] })[0]).toBe(last);
    expect(tools('compress', 'en', { recent: [], favorites: [last] })[0]).toBe(last);
  });
  it('does not offer a job without the words it is about', () => {
    for (const q of ['png to jpg', 'webp to png', 'jpg', 'photo to png', 'png in jpg umwandeln']) for (const lang of ['en', 'de'] as const) expect(jobs(q, lang), `${lang}: ${q}`).not.toContain('photo-resize');
    for (const q of ['html to pdf', 'pdf to html', 'convert html to pdf', 'convert pdf to html']) expect(jobs(q).filter((id) => /word/.test(id)), q).toEqual([]);
    expect(jobs('jpg to pdf')).not.toContain('gap-heic');
    expect(jobs('jpg p')).toEqual([]);
  });
  it('gives both directions of Word and PDF for a plural too', () => expect(jobs('convert pdfs to word')).toEqual(['gap-pdf-word', 'docs-word-pdf']));
  it('searches English words in every language', () => {
    for (const lang of Object.keys(DICTS) as Lang[]) expect(jobs('compress pdf', lang)[0], lang).toBe('pdf-compress');
  });
});

describe('every word fits', () => {
  const filler = new Set(['how', 'to', 'a']);
  const texts = [split('compress images'), split('js pdf')];
  const fits = (q: string) => everyWordFits(q, filler, texts);
  it('needs every word, in any order and in any of the texts', () => {
    expect(fits('pdf compress')).toBe(true);
    expect(fits('how to comp a pdf')).toBe(true);
    // `match` forgives one word out of three; this does not.
    expect(fits('compress images pdf zzz')).toBe(false);
  });
  it('takes words of one or two letters only as whole words', () => {
    expect(fits('compress js')).toBe(true);
    expect(fits('compress pd')).toBe(false);
    expect(fits('compress p')).toBe(false);
  });
  it('does not count filler alone, nothing, or a query that is cut', () => {
    expect(everyWordFits('how to', filler, [split('how to')])).toBe(false);
    expect(fits(' ')).toBe(false);
    expect(fits('pdf '.repeat(25))).toBe(true);
    expect(fits(`${'pdf '.repeat(25)}zzz`)).toBe(false);
  });

  /** The first job and the first tool, each only when every word fits. */
  const first = (q: string, lang: Lang = 'en') => {
    const { jobs: [job], tools: [tool] } = run(lang, q);
    return [job && fitsFully(index(lang), q, job) ? job.id : null, tool && fitsFully(index(lang), q, tool) ? tool.id : null];
  };
  it('tells which jobs and tools fit in full', () => {
    expect(first('make my pdf smaller')[0]).toBe('pdf-compress');
    expect(first('sign pdf zzz')).toEqual([null, null]);
    expect(first('jpg to p')).toEqual([null, null]);
    expect(first('json formatter')).toEqual([null, 'json']);
    expect(first('how to')).toEqual([null, null]);
  });
  it('works with the words of the language shown', () => {
    expect(first('PDF verkleinern', 'de')[0]).toBe('pdf-compress');
    expect(first('компресувати pdf', 'uk')[0]).toBe('pdf-compress');
  });
});
