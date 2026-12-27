import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExtensionArrival } from '../../core/extension/extension-arrival';
import { CHROME_RUNTIME, ChromeRuntime } from '../../core/extension/extension-bridge';
import { EXTENSION_IDS } from '../../core/extension/extension-ids';
import { FileHandoff } from '../../core/files/file-handoff';
import { Handoff } from '../../core/handoff/handoff';
import { StatsService } from '../../core/stats/stats.service';
import { OpenPage } from './open-page';

const ID = 'abcdefghijklmnopabcdefghijklmnop';
const HASH = '#x=abcDEF0123456789_-xyz';
const PNG = btoa(String.fromCharCode(0x89, 0x50, 0x4e, 0x47, 1, 2, 3));

async function render(hash: string, answer: unknown | null) {
  history.replaceState(null, '', '/open' + hash);
  const sendMessage = vi.fn((_id: string, _m: unknown, cb: (r?: unknown) => void) => cb(answer ?? undefined));
  const runtime: ChromeRuntime | null = answer === null ? null : { sendMessage };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: CHROME_RUNTIME, useValue: runtime },
      { provide: EXTENSION_IDS, useValue: [ID] },
      { provide: StatsService, useValue: { record: vi.fn(() => Promise.resolve()) } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(OpenPage);
  await fixture.whenStable();
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, sendMessage, navigate };
}

describe('OpenPage with the browser extension', () => {
  beforeEach(() => { localStorage.clear(); sessionStorage.clear(); URL.createObjectURL = vi.fn(() => 'blob:x'); URL.revokeObjectURL = vi.fn(); });
  afterEach(() => history.replaceState(null, '', '/'));

  it('removes the fragment at once, asks for the content and opens the named tool pre-filled', async () => {
    const { sendMessage, navigate } = await render(HASH + '&tool=json', { ok: true, v: 1, kind: 'text', text: '{"a":1}', source: { host: 'example.com' } });
    expect(location.hash).toBe('');
    expect(sendMessage).toHaveBeenCalledWith(ID, { v: 1, type: 'morph.take', id: 'abcDEF0123456789_-xyz' }, expect.any(Function));
    expect(navigate).toHaveBeenCalledWith(['/', 'json'], { replaceUrl: true });
    expect(TestBed.inject(Handoff).take('json')?.text).toBe('{"a":1}');
    expect(TestBed.inject(ExtensionArrival).held()?.host).toBe('example.com');
  });

  it('opens the QR tool with a page address from the extension, never in the address bar', async () => {
    const url = 'https://shop.example.com/cart?token=s3cret#frag';
    const { navigate } = await render(HASH + '&tool=qr', { ok: true, v: 1, kind: 'text', text: url, tool: 'qr', source: { host: 'shop.example.com' } });
    expect(navigate).toHaveBeenCalledWith(['/', 'qr'], { replaceUrl: true });
    expect(location.href).not.toContain('s3cret');
    expect(TestBed.inject(Handoff).take('qr')?.text).toBe(url);
  });

  it('lets the response name the tool (jwt opens Hash, Base64 & JWT in JWT mode)', async () => {
    const { navigate } = await render(HASH, { ok: true, v: 1, kind: 'text', text: 'a.b.c', tool: 'jwt' });
    expect(navigate).toHaveBeenCalledWith(['/', 'hash'], { replaceUrl: true });
    expect(TestBed.inject(Handoff).take('hash')?.mode).toBe('jwt');
  });

  it('sends an image to the image tool as a file', async () => {
    const { navigate } = await render(HASH + '&tool=ocr', { ok: true, v: 1, kind: 'image', mime: 'image/png', base64: PNG, name: 'a.png' });
    expect(navigate).toHaveBeenCalledWith(['/', 'photo'], { replaceUrl: true });
    const got = TestBed.inject(FileHandoff).takeWithMode('photo');
    expect(got?.mode).toBe('ocr');
    expect(got?.files[0].type).toBe('image/png');
  });

  it('shows the picker, as plain text, when no tool is named; picking a tool hands the content over', async () => {
    const { el, fixture, navigate } = await render(HASH, { ok: true, v: 1, kind: 'text', text: '<img src=x onerror=alert(1)>{"a":1}' });
    expect(navigate).not.toHaveBeenCalled();
    expect(el.querySelector('img')).toBeNull();
    expect(el.textContent).toContain('<img src=x onerror=alert(1)>');
    const buttons = Array.from(el.querySelectorAll<HTMLButtonElement>('button.tool'));
    expect(buttons.length).toBeGreaterThan(3);
    buttons.find((b) => b.textContent?.includes('JSON formatter'))!.click();
    fixture.detectChanges();
    expect(navigate).toHaveBeenCalledWith(['/', 'json'], { replaceUrl: true });
    expect(TestBed.inject(Handoff).take('json')?.text).toContain('onerror');
  });

  it('says what the text looks like: a polite announcement, the suggested tool first with a label, and it opens with its setting', async () => {
    const { el, fixture, navigate } = await render(HASH, { ok: true, v: 1, kind: 'text', text: '*/5 * * * *' });
    const live = el.querySelector('[role=status].sr-only')!;
    expect(live.textContent).toContain('Looks like a cron expression');
    expect(live.textContent).toContain('Suggested first: Timestamps, time zones and cron');
    const first = el.querySelector<HTMLButtonElement>('button.tool')!;
    expect(first.textContent).toContain('Timestamps, time zones and cron');
    expect(first.textContent).toContain('Looks like a cron expression');
    first.click();
    fixture.detectChanges();
    expect(navigate).toHaveBeenCalledWith(['/', 'time'], { replaceUrl: true });
    expect(TestBed.inject(Handoff).take('time')?.mode).toBe('cron');
    const rec = TestBed.inject(StatsService).record as unknown as ReturnType<typeof vi.fn>;
    expect(rec).toHaveBeenCalledWith(expect.objectContaining({ tool: 'time', converter: 'extension-suggest-cron' }));
  });

  it('moves focus to the suggested row once, unless the person already moved it', async () => {
    const a = await render(HASH, { ok: true, v: 1, kind: 'text', text: '*/5 * * * *' });
    document.body.append(a.el);
    a.fixture.detectChanges();
    await new Promise((r) => setTimeout(r));
    expect(document.activeElement).toBe(a.el.querySelector('button.tool'));
    expect(a.el.querySelector('button.tool')?.closest('li')?.classList.contains('wide')).toBe(true);
    a.el.remove();
    TestBed.resetTestingModule();
    const b = await render(HASH, { ok: true, v: 1, kind: 'text', text: '*/5 * * * *' });
    const other = document.createElement('button');
    document.body.append(b.el, other);
    other.focus();
    b.fixture.detectChanges();
    await new Promise((r) => setTimeout(r));
    expect(document.activeElement).toBe(other);
    other.remove(); b.el.remove();
  });

  it('keeps an empty announcement and no label for text that looks like nothing', async () => {
    const { el } = await render(HASH, { ok: true, v: 1, kind: 'text', text: 'just some words' });
    expect(el.querySelector('[role=status].sr-only')?.textContent?.trim()).toBe('');
    expect(el.querySelector('.tag')).toBeNull();
  });

  it('shows the image picker with a Blob preview that is revoked when the page is left', async () => {
    const { el, fixture } = await render(HASH, { ok: true, v: 1, kind: 'image', mime: 'image/png', base64: PNG });
    expect(el.querySelector('img.thumb')?.getAttribute('src')).toBe('blob:x');
    expect(el.textContent).toContain('Remove background');
    fixture.destroy();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x');
  });

  it('explains an expired link', async () => {
    const { el, navigate } = await render(HASH, { ok: false, v: 1, error: 'gone' });
    expect(el.querySelector('[role=alert]')?.textContent).toContain('This link was already used or expired');
    expect(el.querySelector('a.back')?.getAttribute('href')).toBe('/');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('explains too large and unsupported answers', async () => {
    const large = (await render(HASH, { ok: false, v: 1, error: 'too_large' })).el.textContent ?? '';
    expect(large).toContain('That selection is too large');
    // The caps are 5,000,000 and 25,000,000 bytes: the message says 5 MB and 25 MB, not 4.8 and 24.
    expect(large).toContain('up to 5 MB of text and 25 MB for an image');
    TestBed.resetTestingModule();
    expect((await render(HASH, { ok: false, v: 1, error: 'unsupported' })).el.textContent).toContain('There was nothing Morph can open');
  });

  it('shows the drop zone for an unreadable image and sends a dropped file on', async () => {
    const { el, fixture } = await render(HASH + '&tool=bgremove', { ok: false, v: 1, error: 'unreadable' });
    expect(el.textContent).toContain('Morph could not read this image');
    const input = el.querySelector<HTMLInputElement>('input[type=file]')!;
    expect(input).toBeTruthy();
    const nav = TestBed.inject(Router).navigate as unknown as ReturnType<typeof vi.fn>;
    Object.defineProperty(input, 'files', { value: [new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'b.png', { type: 'image/png' })] });
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(nav).toHaveBeenCalledWith(['/', 'bgremove'], { replaceUrl: true });
  });

  it('gives the unreadable and blocked cards an exit, no intro line, and focus on "Choose a file"', async () => {
    for (const error of ['unreadable', 'blocked'] as const) {
      const { el, fixture } = await render(HASH + '&tool=ocr', { ok: false, v: 1, error });
      expect(el.querySelector('a.back')?.getAttribute('href'), error).toBe('/');
      expect(el.querySelector('a.back')?.textContent, error).toContain('Choose a tool');
      expect(el.textContent, error).not.toContain('Pick a tool for it');
      expect(el.querySelector('section[role=alert]'), error).toBeTruthy();
      const choose = el.querySelector<HTMLElement>('label.btn')!;
      expect(choose.getAttribute('tabindex'), error).toBe('0');
      fixture.detectChanges();
      expect(el.ownerDocument.activeElement, error).toBe(choose);
      TestBed.resetTestingModule();
    }
  });

  it('asks what to do with a file, in place of the title and the intro line', async () => {
    const { el, fixture } = await render('', null);
    expect(el.textContent).not.toContain('Pick a tool for it');
    TestBed.inject(FileHandoff).hold([new File(['{}'], 'a.json', { type: 'application/json' })]);
    await fixture.whenStable();
    expect(Array.from(el.querySelectorAll('h1'), (h) => h.textContent)).toEqual(['What do you want to do with it?']);
    expect(el.textContent).not.toContain('Pick a tool for it');
  });

  it('lists what can be done with a file, best first, with the name of the tool, and sends it to the tab', async () => {
    const { el, fixture, navigate } = await render('', null);
    const hold = async (...files: File[]) => { TestBed.inject(FileHandoff).hold(files); await fixture.whenStable(); };
    const rows = () => Array.from(el.querySelectorAll<HTMLButtonElement>('button.tool'), (b) => [b.querySelector('.name')!.textContent, b.querySelector('small')?.textContent]);
    await hold(new File(['x'], 'song.mp3'));
    expect(rows()).toEqual([
      ['Write down the notes of a melody or a piano', 'Convert audio'], ['Turn speech into text', 'Convert audio'], ['Convert a sound file to MP3', 'Convert audio'], ['Trim a sound file', 'Convert audio'], ['Make a ZIP file', expect.any(String)],
    ]);
    await hold(new File(['x'], 'a.pdf'), new File(['x'], 'b.txt'));
    expect(rows().map((r) => r[0])).toEqual(['Make a ZIP file']);
    expect(el.textContent).toContain('and 1 more');
    await hold(new File(['x'], 'song.mp3'));
    el.querySelectorAll<HTMLButtonElement>('button.tool')[1].click();
    expect(navigate).toHaveBeenCalledWith(['/', 'audio'], { replaceUrl: false });
    expect(TestBed.inject(FileHandoff).takeWithMode('audio')).toMatchObject({ mode: 'transcribe', files: [{ name: 'song.mp3' }] });
  });

  it('sends the text of a file on, but refuses one that is not text and stays on the page', async () => {
    const { el, fixture, navigate } = await render('', null);
    const hold = async (f: File) => { TestBed.inject(FileHandoff).hold([f]); await fixture.whenStable(); };
    const pick = () => Array.from(el.querySelectorAll<HTMLButtonElement>('button.tool')).find((b) => b.textContent?.includes('JSON formatter'))!.click();
    await hold(new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0])], 'photo.json'));
    pick();
    await vi.waitFor(() => { fixture.detectChanges(); expect(el.querySelector('[role=alert]')?.textContent).toBe('“photo.json” was not opened. That file does not look like text. Choose a UTF-8 text file instead.'); });
    expect(navigate).not.toHaveBeenCalled();
    await hold(new File(['{"a":'], 'broken.json'));
    expect(el.querySelector('[role=alert]')).toBeNull();
    pick();
    await vi.waitFor(() => expect(navigate).toHaveBeenCalled());
    expect(TestBed.inject(Handoff).take('json')?.text).toBe('{"a":');
  });

  it.each([
    ['empty', new File([], 'e.json'), '“e.json” was not opened. That file is empty.'],
    ['a PDF', new File(['%PDF-1.7\n'], 'p.json'), '“p.json” was not opened. That file does not look like text. Choose a UTF-8 text file instead.'],
  ])('refuses a file that is %s and stays on the page', async (_n, file, message) => {
    const { el, fixture, navigate } = await render('', null);
    TestBed.inject(FileHandoff).hold([file]);
    await fixture.whenStable();
    Array.from(el.querySelectorAll<HTMLButtonElement>('button.tool')).find((b) => b.textContent?.includes('JSON formatter'))!.click();
    await vi.waitFor(() => { fixture.detectChanges(); expect(el.querySelector('[role=alert]')?.textContent).toBe(message); });
    expect(navigate).not.toHaveBeenCalled();
    expect(TestBed.inject(Handoff).take('json')).toBeNull();
  });

  it('does not send a file on when a newer one arrived while it was being read', async () => {
    const { el, fixture, navigate } = await render('', null);
    let done!: () => void;
    const wait = new Promise<void>((ok) => (done = ok));
    const old = new File(['old'], 'old.json');
    old.slice = () => Object.assign(new Blob(['old']), { text: async () => { await wait; return 'old'; } });
    TestBed.inject(FileHandoff).hold([old]);
    await fixture.whenStable();
    Array.from(el.querySelectorAll<HTMLButtonElement>('button.tool')).find((b) => b.textContent?.includes('JSON formatter'))!.click();
    TestBed.inject(FileHandoff).hold([new File(['new'], 'new.json')]);
    await fixture.whenStable();
    done();
    await new Promise((r) => setTimeout(r));
    expect(navigate).not.toHaveBeenCalled();
    expect(TestBed.inject(Handoff).take('json')).toBeNull();
  });

  it('keeps the list of tools when the banner is closed, and then shows the intro line', async () => {
    const { el, fixture } = await render(HASH, { ok: true, v: 1, kind: 'text', text: 'just some words' });
    expect(el.textContent).not.toContain('Pick a tool for it');
    TestBed.inject(ExtensionArrival).closeBanner();
    await fixture.whenStable();
    expect(el.querySelectorAll('button.tool').length).toBeGreaterThan(3);
    expect(el.textContent).toContain('Pick a tool for it');
  });

  it('forgets waiting content when newer files arrive, and offers tools for those', async () => {
    const { el, fixture } = await render(HASH, { ok: true, v: 1, kind: 'image', mime: 'image/png', base64: PNG, name: 'old.png' });
    expect(el.textContent).toContain('old.png');
    TestBed.inject(FileHandoff).hold([new File(['%PDF'], 'new.pdf', { type: 'application/pdf' })]);
    await fixture.whenStable();
    expect(TestBed.inject(ExtensionArrival).held()).toBeNull();
    expect(TestBed.inject(FileHandoff).held().length).toBe(1);
    expect(el.textContent).toContain('new.pdf');
    expect(el.textContent).not.toContain('old.png');
  });

  it('forgets waiting content when shared text arrives', async () => {
    const { el, fixture } = await render(HASH, { ok: true, v: 1, kind: 'text', text: 'older selection' });
    const page = fixture.componentInstance as any;
    page.route.snapshot = { queryParamMap: new Map([['text', 'newer text']]) };
    page.fromAddress();
    await fixture.whenStable();
    expect(TestBed.inject(ExtensionArrival).held()).toBeNull();
    expect(el.querySelector('pre')?.textContent).toBe('newer text');
  });

  it('tells a broken link from a plain visit, asks nothing and cleans the address', async () => {
    const { el, sendMessage } = await render('#x=abc&tool=json', { ok: true, v: 1, kind: 'text', text: 'x' });
    expect(el.querySelector('[role=alert]')?.textContent).toContain('That link was not valid');
    expect(sendMessage).not.toHaveBeenCalled();
    expect(location.hash).toBe('');
  });

  it('explains a blocked page and still offers the drop zone', async () => {
    const { el } = await render(HASH + '&tool=ocr', { ok: false, v: 1, error: 'blocked' });
    expect(el.textContent).toContain('Morph could not capture this page');
    expect(el.textContent).toContain('chrome:// pages');
    expect(el.querySelector('input[type=file]')).toBeTruthy();
  });

  it('rejects a damaged response and says nothing came over / unreadable, without opening a tool', async () => {
    const { el, navigate } = await render(HASH, { ok: true, v: 1, kind: 'image', mime: 'image/svg+xml', base64: PNG });
    expect(el.textContent).toContain('Morph could not read this image');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('explains a visit without the extension and links home', async () => {
    const { el } = await render(HASH, null);
    expect(el.textContent).toContain('Morph could not reach the browser extension');
    expect(el.querySelector('a.back')?.getAttribute('href')).toBe('/');
  });

  it('does nothing extra on a plain visit', async () => {
    const { el, sendMessage } = await render('', { ok: true, v: 1, kind: 'text', text: 'x' });
    expect(sendMessage).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Nothing to open');
  });
});
