import { describe, expect, it } from 'vitest';
import { matchTools } from './file-handoff';

const ids = (name: string, type = '', size = 10) => matchTools({ name, type, size }).map((m) => m.tool);

describe('matchTools', () => {
  it('offers the data converter for TOML, XML and CSV text, after the tools that already took the file', () => {
    expect(ids('a.toml')).toContain('data');
    expect(ids('a.xml')).toContain('data');
    expect(ids('a.yaml').indexOf('yaml')).toBeLessThan(ids('a.yaml').indexOf('data'));
  });

  it('finds tools by extension or type', () => {
    expect(ids('a.csv')).toContain('csv');
    expect(ids('a.json')).toEqual(expect.arrayContaining(['json', 'types', 'yaml']));
    expect(ids('x', 'application/pdf')).toEqual(['pdf']);
    expect(ids('p.PNG')).toEqual(expect.arrayContaining(['image', 'photo']));
    expect(ids('v.mp4')).toEqual(expect.arrayContaining(['video', 'audio']));
    expect(ids('a.svg')).toContain('svg');
  });
  it('sends .py files to the Python sandbox as text', () => {
    expect(ids('script.py')).toEqual(['python']);
    expect(ids('x', 'text/x-python')).toEqual(['python']);
    expect(matchTools({ name: 'a.py', type: '', size: 5 })[0].text).toBe(true);
  });
  it('sends .js and .mjs files to the JavaScript sandbox as text', () => {
    expect(ids('app.js')).toEqual(['javascript']);
    expect(ids('mod.MJS')).toEqual(['javascript']);
    expect(ids('x', 'text/javascript')).toEqual(['javascript']);
    expect(matchTools({ name: 'a.js', type: '', size: 5 })[0].text).toBe(true);
  });
  it('sends .cs and .csx files to the C# sandbox as text', () => {
    expect(ids('Program.cs')).toEqual(['csharp']);
    expect(ids('a.CSX')).toEqual(['csharp']);
    expect(matchTools({ name: 'a.cs', type: '', size: 5 })[0].text).toBe(true);
  });
  it('marks text hand-overs and skips huge text files', () => {
    expect(matchTools({ name: 'a.json', type: '', size: 5 }).find((m) => m.tool === 'json')?.text).toBe(true);
    expect(ids('a.json', '', 3_000_000)).not.toContain('json');
    expect(ids('big.mp4', '', 3_000_000)).toContain('video');
  });
  it('offers the background remover for PNG, JPEG and WebP, after image, photo and data URI, never first', () => {
    for (const [name, type] of [['a.png', 'image/png'], ['a.jpg', 'image/jpeg'], ['a.webp', 'image/webp']]) {
      const t = ids(name, type);
      expect(t).toContain('bgremove');
      expect(t[0]).not.toBe('bgremove');
      for (const before of ['image', 'photo', 'datauri']) expect(t.indexOf(before)).toBeLessThan(t.indexOf('bgremove'));
    }
    expect(ids('a.gif', 'image/gif')).not.toContain('bgremove');
    expect(ids('a.svg', 'image/svg+xml')).not.toContain('bgremove');
  });
  it('offers nothing for unknown files', () => {
    expect(ids('a.xyz', 'application/octet-stream')).toEqual([]);
  });
  it('lists each tool once', () => {
    const t = ids('a.csv', 'text/csv');
    expect(new Set(t).size).toBe(t.length);
  });
});

describe('FileHandoff mode', () => {
  it('passes the mode along and hands the files over once', async () => {
    const { TestBed } = await import('@angular/core/testing');
    const { Router } = await import('@angular/router');
    const { FileHandoff } = await import('./file-handoff');
    TestBed.configureTestingModule({ providers: [{ provide: Router, useValue: { url: '/', navigate: () => Promise.resolve(true) } }] });
    const h = TestBed.inject(FileHandoff);
    h.hold([new File(['x'], 'a.png', { type: 'image/png' })]);
    h.send('photo', 'ocr');
    expect(h.takeWithMode('photo')?.mode).toBe('ocr');
    expect(h.takeWithMode('photo')).toBeNull();
  });
});

describe('FileHandoff when the move does not happen', () => {
  const files = [new File(['x'], 'a.png', { type: 'image/png' })];
  async function make(url: string, navigate: () => Promise<boolean>) {
    const { TestBed } = await import('@angular/core/testing');
    const { Router } = await import('@angular/router');
    const { FileHandoff } = await import('./file-handoff');
    TestBed.configureTestingModule({ providers: [{ provide: Router, useValue: { url, navigate } }] });
    return TestBed.inject(FileHandoff);
  }
  const settle = () => new Promise((r) => setTimeout(r));
  const ways: [string, () => Promise<boolean>][] = [['refused', () => Promise.resolve(false)], ['failed', () => Promise.reject(new Error('chunk'))]];

  // An unhandled rejection fails the run by itself.
  it.each(ways)('%s: choose gives false and forgets the files', async (_n, navigate) => {
    const h = await make('/csv', navigate);
    expect(await h.choose(files)).toBe(false);
    expect(h.held()).toEqual([]);
  });
  it.each(ways)('%s: send forgets the files', async (_n, navigate) => {
    const h = await make('/', navigate);
    h.hold(files);
    h.send('photo');
    await settle();
    expect([h.held(), h.take('photo')]).toEqual([[], null]);
  });
  it.each(ways)('%s: files that the Open page shows stay', async (_n, navigate) => {
    const open = await make('/open', navigate);
    open.hold(files);
    open.send('photo');
    await settle();
    expect([open.held(), open.take('photo')]).toEqual([files, null]);
  });
  it('newer files stay when an older move is refused', async () => {
    const h = await make('/csv', () => Promise.resolve(false));
    const newer = [new File(['y'], 'b.png')];
    const old = h.choose(files);
    h.hold(newer);
    await old;
    expect(h.held()).toBe(newer);
  });
});
