import { Component, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FileHandoff } from '../core/files/file-handoff';
import { InMemoryOutboxStore } from '../core/stats/outbox-store';
import { OUTBOX_STORE } from '../core/stats/stats.service';
import { BatchPage } from './batch/batch-page';
import { BgRemovePage } from './bgremove/bgremove-page';
import { BgModelService } from './bgremove/bg-model.service';
import { BGREMOVE_RUNNER } from './bgremove/bgremove-runner';
import { DatauriPage } from './datauri/datauri-page';
import { ImagePage } from './image/image-page';
import { IMAGE_RUNNER } from './image/image-runner';
import { ImgeditPage } from './imgedit/imgedit-page';
import { PhotoPage } from './photo/photo-page';

// The OCR engine itself is replaced; everything around it (the page, the file checks, the real statistics) is real.
const ocr = vi.hoisted(() => ({ recognize: vi.fn(), terminate: vi.fn(async () => undefined) }));
vi.mock('tesseract.js', () => {
  const createWorker = async () => ocr;
  return { createWorker, default: { createWorker } };
});

/** Every field a statistics event may carry (docs/design/2026-12-12-morph-architecture.md). */
const ALLOWED = new Set(['eventId', 'installId', 'occurredAt', 'tool', 'converter', 'inputExt', 'outputExt', 'sizeBytes', 'status', 'errorType', 'errorMessage', 'appVersion', 'timeZone', 'locale']);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
/** A real 1x1 JPEG, so that a real PDF can be made of it. */
const JPEG = Uint8Array.from(atob('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA='), (c) => c.charCodeAt(0));

@Component({ template: '' })
class Blank {}

const png = (name: string) => new File([PNG], name, { type: 'image/png' });
const text = (name: string) => new File(['hello'], name, { type: 'text/plain' });
const decode = vi.fn();
const imageRun = vi.fn();
const bgRun = vi.fn();
let store: InMemoryOutboxStore;
let fixture: ComponentFixture<unknown>;
let el: HTMLElement;

const settle = async () => {
  await new Promise((r) => setTimeout(r, 20));
  await fixture.whenStable();
};
function open<T>(type: Type<T>): any {
  fixture = TestBed.createComponent(type);
  el = fixture.nativeElement;
  document.body.append(el);
  return fixture.componentInstance;
}
const drop = async (...files: File[]) => {
  const ev = Object.assign(new Event('drop', { bubbles: true, cancelable: true }), { dataTransfer: { types: ['Files'], files, dropEffect: 'copy' } });
  el.querySelector('h1')!.dispatchEvent(ev);
  await settle();
  return ev;
};
const paste = async (files: File[], target: Element = document.body) => {
  const ev = Object.assign(new Event('paste', { bubbles: true, cancelable: true }), { clipboardData: { files } });
  target.dispatchEvent(ev);
  await settle();
  return ev;
};
/** What the home page, "Open with" and the extension do: hold the files and move to the tool. */
const handOver = async (tool: string, files: File[], mode?: string) => {
  const handoff = TestBed.inject(FileHandoff);
  handoff.hold(files);
  expect(handoff.send(tool, mode)).toBe(true);
};
const button = (label: string) => [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)!;
const fileName = () => el.querySelector('.zone .name')?.textContent;
const alert = () => el.querySelector('[role=alert]')?.textContent;
const events = async () => {
  await new Promise((r) => setTimeout(r, 20));
  return store.peek(100);
};

beforeEach(() => {
  store = new InMemoryOutboxStore();
  decode.mockReset().mockImplementation(async () => ({ width: 4, height: 3, close: () => undefined }));
  imageRun.mockReset().mockResolvedValue({ blob: new Blob(['y']), width: 4, height: 3 });
  bgRun.mockReset().mockResolvedValue({ mask: new Uint8Array(4), size: 2 });
  ocr.recognize.mockReset().mockResolvedValue({ data: { text: 'words in the picture' } });
  vi.stubGlobal('createImageBitmap', decode);
  vi.stubGlobal('ImageData', class { constructor(readonly data: Uint8ClampedArray, readonly width: number, readonly height: number) {} });
  // The statistics server is unreachable, so events stay in the outbox; the OCR language file "exists".
  vi.stubGlobal('fetch', vi.fn(async (_: unknown, init?: RequestInit) => {
    if (init?.method === 'HEAD') return new Response(null, { status: 200, headers: { 'content-type': 'application/octet-stream' } });
    return new Response(null, { status: 500 });
  }));
  vi.stubGlobal('Image', class { onload?: () => void; naturalWidth = 4; naturalHeight = 3; set src(_: string) { setTimeout(() => this.onload?.()); } });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(new Proxy({}, { get: (_, k) => (k === 'getImageData' ? () => ({ data: new Uint8ClampedArray(64) }) : () => undefined), set: () => true }) as any);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done, type) => done(new Blob([JPEG], { type })));
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
  vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
  TestBed.configureTestingModule({
    providers: [
      provideRouter(['image', 'photo', 'datauri', 'bgremove'].map((path) => ({ path, component: Blank }))),
      { provide: OUTBOX_STORE, useValue: store },
      { provide: IMAGE_RUNNER, useValue: { run: imageRun } },
      { provide: BGREMOVE_RUNNER, useValue: { run: bgRun, dispose: () => undefined } },
    ],
  });
  TestBed.overrideComponent(BgRemovePage, {
    set: {
      providers: [{
        provide: BgModelService,
        useValue: { model: { size: 4, bytes: 4 }, status: () => 'ready', savedBytes: () => 0, refresh: async () => undefined, cancel: () => undefined, bytes: async () => new ArrayBuffer(1) },
      }],
    },
  });
});
afterEach(() => {
  el?.remove();
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('image tools: what the statistics hold after choosing files', () => {
  const check = async (count: number) => {
    const sent = await events();
    expect(sent).toHaveLength(count);
    for (const e of sent) expect(Object.keys(e).filter((k) => !ALLOWED.has(k))).toEqual([]);
    expect(JSON.stringify(sent).toLowerCase()).not.toContain('secret');
    return sent;
  };

  it('Images to PDF keeps the names out, also of the refused files', async () => {
    const page = open(PhotoPage);
    page.setMode('pdf');
    await drop(png('secret-one.png'), text('secret-notes.txt'), png('secret-two.png'));
    await page.run();
    await settle();
    expect(el.querySelector('a[download]')).not.toBeNull();
    const [e] = await check(1);
    expect([e.tool, e.converter, e.inputExt, e.outputExt, e.status]).toEqual(['photo', 'pdf', 'png', 'pdf', 'ok']);
  });

  it('text recognition keeps the names out when it works and when the engine fails with one in its message', async () => {
    const page = open(PhotoPage);
    page.setMode('ocr');
    await drop(png('secret-scan.png'));
    await page.readText();
    await settle();
    expect(el.querySelector('textarea')?.value).toBe('words in the picture');
    ocr.recognize.mockRejectedValueOnce(new Error('cannot read /home/me/secret-scan.png'));
    await page.readText();
    await settle();
    const sent = await check(2);
    expect(sent.map((e) => [e.converter, e.inputExt, e.status]).sort()).toEqual([['ocr', 'png', 'error'], ['ocr', 'png', 'ok']]);
    expect(JSON.stringify(sent)).not.toContain('words in the picture');
  });

  it('resize, image converter, background and data URI keep the names out', async () => {
    let page = open(PhotoPage);
    await drop(png('secret-a.png'));
    await page.run();
    fixture.destroy();

    open(ImagePage);
    await drop(png('secret-b.png'));
    fixture.destroy();

    open(BgRemovePage);
    await drop(png('secret-c.png'));
    fixture.destroy();

    page = open(DatauriPage);
    vi.stubGlobal('navigator', { language: 'en', clipboard: { writeText: async () => undefined } });
    await drop(png('secret-d.png'));
    await page.copy();

    await check(4);
  });
});

describe('image tools: pasting still works', () => {
  for (const [name, type] of [['image converter', ImagePage], ['background remover', BgRemovePage], ['data URI', DatauriPage]] as const) {
    it(`${name}: opens a pasted image, keeps it after a paste it refuses, and leaves a text paste alone`, async () => {
      open(type as Type<unknown>);
      await settle();
      expect((await paste([png('pasted.png')])).defaultPrevented).toBe(true);
      expect(fileName()).toBe('pasted.png');
      expect((await paste([])).defaultPrevented).toBe(false);
      decode.mockRejectedValueOnce(new Error('bad'));
      if (type === DatauriPage) await paste([new File(['not a picture'], 'bad.png', { type: 'image/png' })]);
      else await paste([png('bad.png')]);
      expect(alert()).toContain('“bad.png” was not opened.');
      expect(alert()).toContain('“pasted.png” is still open.');
      expect(fileName()).toBe('pasted.png');
    });
  }

  it('text recognition: opens a pasted image, but not one pasted into a box or into another tab', async () => {
    const page = open(PhotoPage);
    await settle();
    expect((await paste([png('a.png')])).defaultPrevented).toBe(false);
    expect(fileName()).toBeUndefined();
    page.setMode('ocr');
    await settle();
    expect((await paste([png('a.png')])).defaultPrevented).toBe(true);
    expect(fileName()).toBe('a.png');
    expect((await paste([png('b.png')], el.querySelector('select')!)).defaultPrevented).toBe(false);
    expect(fileName()).toBe('a.png');
    await paste([new File(['x'], '', { type: 'image/png' })]);
    expect(fileName()).toBe('Pasted image');
  });
});

describe('image tools: files handed over by the home page or the extension', () => {
  for (const [tool, type] of [['image', ImagePage], ['bgremove', BgRemovePage], ['datauri', DatauriPage], ['photo', PhotoPage]] as const) {
    it(`${tool} opens the file, and nothing is handed over twice`, async () => {
      await handOver(tool, [png('over.png')]);
      open(type as Type<unknown>);
      await settle();
      expect([fileName(), alert()]).toEqual(['over.png', undefined]);
      expect(TestBed.inject(FileHandoff).take(tool)).toBeNull();
      expect(TestBed.inject(Router).url).toBe(`/${tool}`);
    });

    it(`${tool} says why a damaged file is not opened`, async () => {
      decode.mockRejectedValue(new Error('bad'));
      vi.stubGlobal('Image', class { onerror?: () => void; set src(_: string) { setTimeout(() => this.onerror?.()); } });
      await handOver(tool, [png('broken.png')]);
      open(type as Type<unknown>);
      await settle();
      expect(alert()).toContain('“broken.png” was not opened. This image is damaged');
      expect(fileName()).toBeUndefined();
    });
  }

  it('photo opens in text recognition when that was asked for', async () => {
    await handOver('photo', [png('scan.png')], 'ocr');
    open(PhotoPage);
    await settle();
    expect(fileName()).toBe('scan.png');
    expect(button('Read text')).toBeDefined();
  });
});

describe('image tools: Cancel and busy pages', () => {
  it('Cancel of text recognition keeps the image, shows no error, records nothing and reads again', async () => {
    const page = open(PhotoPage);
    page.setMode('ocr');
    await drop(png('a.png'));
    ocr.recognize.mockReturnValueOnce(new Promise(() => undefined));
    const reading = page.readText();
    await settle();
    const ev = await drop(png('b.png'));
    expect([ev.defaultPrevented, fileName()]).toEqual([true, 'a.png']);
    button('Cancel').click();
    await reading;
    await settle();
    expect([fileName(), alert(), el.querySelector('textarea')]).toEqual(['a.png', undefined, null]);
    expect(await events()).toEqual([]);
    await page.readText();
    await settle();
    expect(el.querySelector('textarea')?.value).toBe('words in the picture');
  });

  it('a drop while many images are converted changes nothing and is not left to the browser', async () => {
    const page = open(BatchPage);
    await drop(png('a.png'));
    let go!: (v: unknown) => void;
    decode.mockReturnValueOnce(new Promise((r) => { go = r; }));
    const job = page.run();
    await settle();
    const ev = await drop(png('b.png'));
    expect([ev.defaultPrevented, fileName()]).toEqual([true, '1 image']);
    go({ width: 4, height: 3, close: () => undefined });
    await job;
    await settle();
    expect(el.querySelector('a[download]')).not.toBeNull();
  });

  it('batch takes no more than 200 images and says so', async () => {
    open(BatchPage);
    await drop(...Array.from({ length: 201 }, (_, i) => png(`${i}.png`)));
    expect(fileName()).toBe('200 images');
    expect(el.textContent).toContain('Only the first 200 images are used.');
  });

  it('a drop with no file in it does nothing', async () => {
    open(ImgeditPage);
    await settle();
    await drop(png('a.png'));
    await drop();
    expect([fileName(), alert()]).toEqual(['a.png', undefined]);
  });
});
