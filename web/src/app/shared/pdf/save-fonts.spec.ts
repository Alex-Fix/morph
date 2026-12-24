import { describe, expect, it, vi } from 'vitest';
import { saveFonts } from './save-fonts';

const FOLDER = 'https://x/fonts/liberation-2.1.5/';

function browser(o: { controller?: boolean; saveData?: boolean; saved?: string[]; fetch?: () => Promise<Response> } = {}) {
  const saved = new Set(o.saved);
  const sw = Object.assign(new EventTarget(), { controller: o.controller === false ? null : {} });
  const fetch = vi.fn(async (url: string) => {
    const r = await (o.fetch?.() ?? Promise.resolve(new Response('font')));
    if (r.ok) saved.add(url);
    return r;
  });
  const win = { navigator: { serviceWorker: sw, connection: { saveData: o.saveData } }, caches: { match: async (url: string) => (saved.has(url) ? new Response('') : undefined) }, fetch };
  return { win: win as unknown as Window, sw, fetch, saved };
}

describe('saveFonts', () => {
  it('asks for all twelve files, once', async () => {
    const b = browser({ saved: [`${FOLDER}LiberationSans-Regular.ttf`] });
    await saveFonts(FOLDER, b.win);
    expect(b.fetch).toHaveBeenCalledTimes(11);
    expect(b.saved.size).toBe(12);
    for (const f of ['LiberationSans-Bold.ttf', 'LiberationSerif-Regular.ttf', 'LiberationMono-BoldItalic.ttf']) expect(b.saved).toContain(FOLDER + f);
    await saveFonts(FOLDER, b.win);
    expect(b.fetch).toHaveBeenCalledTimes(11);
  });
  it('waits until the service worker is in charge, and runs once at a time', async () => {
    const b = browser({ controller: false });
    const job = saveFonts(FOLDER, b.win);
    await saveFonts(FOLDER, b.win);
    expect(b.fetch).not.toHaveBeenCalled();
    b.sw.dispatchEvent(new Event('controllerchange'));
    await job;
    expect(b.fetch).toHaveBeenCalledTimes(12);
  });
  it.each([
    ['offline', async () => { throw new TypeError('Failed to fetch'); }],
    ['an error from the server', async () => new Response('', { status: 504 })],
  ])('stops quietly (%s) and tries again after the next PDF', async (_name, answer: () => Promise<Response>) => {
    const b = browser({ fetch: answer });
    await expect(saveFonts(FOLDER, b.win)).resolves.toBeUndefined();
    expect(b.fetch).toHaveBeenCalledTimes(1);
    await saveFonts(FOLDER, b.win);
    expect(b.fetch).toHaveBeenCalledTimes(2);
  });
  it('downloads nothing without a service worker or when data should be saved', async () => {
    const b = browser({ saveData: true });
    await saveFonts(FOLDER, b.win);
    expect(b.fetch).not.toHaveBeenCalled();
    await saveFonts(FOLDER, { ...b.win, navigator: {} } as unknown as Window);
    await saveFonts(FOLDER, null);
    expect(b.fetch).not.toHaveBeenCalled();
  });
});
