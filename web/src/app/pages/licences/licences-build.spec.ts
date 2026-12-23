import { beforeAll, describe, expect, it } from 'vitest';
import * as lib from '../../../../scripts/licences-lib.mjs';
import list from '../../../licences/components.json';
import source from '../../../licences/ffmpeg-source.json';
import { FFMPEG_CORE_VERSION } from '../../shared/ffmpeg/ffmpeg-assets';

// The tests run from web/. node:fs is loaded dynamically so the browser tsconfig needs no node types.
let read: (p: string) => string;
beforeAll(async () => {
  const name = 'node:fs';
  const fs = (await import(/* @vite-ignore */ name)) as { readFileSync(p: string, enc: string): string };
  read = (p) => fs.readFileSync(p, 'utf8');
});

const part = { id: 'x', name: 'X', version: '1', licence: 'MIT', folder: 'x', text: '/x/1/NOTICE.txt', source: 'https://example.test' };

describe('build check of the served folders', () => {
  const good = ['x/1/x.wasm', 'x/1/NOTICE.txt', 'licences/third-party.txt', 'main.js'];
  it('passes when every engine folder has a notice and an entry', () => {
    expect(lib.folderProblems(good, [part])).toEqual([]);
  });
  it('fails for an engine, model or font without a notice, also in a deeper folder', () => {
    expect(lib.folderProblems(['x/1/x.wasm', 'licences/third-party.txt'], [part]).join()).toContain('/x/1/ has no NOTICE.txt');
    for (const f of ['y/2/a.ttf', 'y/2/a.pfb', 'y/2/onnx/a.onnx', 'y/2/a.woff2', 'y/2/a.so', 'y/2/a.wasm.js']) expect(lib.folderProblems([...good, f], [part]).length, f).toBe(2);
  });
  it('fails for an engine at the top of the site', () => {
    expect(lib.folderProblems([...good, 'loose.wasm'], [part]).join()).toContain('loose.wasm');
  });
  it('fails when the page would link to a missing file', () => {
    expect(lib.folderProblems(good, [part, { ...part, text: '/x/2/NOTICE.txt' }]).join()).toContain('/x/2/NOTICE.txt is not in the build');
    expect(lib.folderProblems(good.slice(0, 2), [part]).join()).toContain('third-party.txt');
  });
  it('asks for the installed versions on the page', () => {
    const p = { ...part, package: 'x' };
    expect(lib.checkComponents([p], () => '1')).toEqual([]);
    expect(lib.checkComponents([p], () => '2').length).toBe(1);
  });
});

describe('list of bundled libraries', () => {
  const rule = '-'.repeat(80);
  const angular = `\n${rule}\nPackage: a\nLicense: "MIT"\n\nText of a\n\n${rule}\nPackage: b\nLicense: "MIT"\n\n\n${rule}\n`;
  const extra = { b: { text: 'Text of b\n', url: 'https://example.test/b' } };
  it('adds missing texts and packages inside other packages', () => {
    const out = lib.bundledList(angular, extra, [{ name: 'c', inside: 'a', licence: 'MIT', text: 'Text of c' }]);
    for (const t of ['Text of a', 'Text from https://example.test/b\n\nText of b', 'Part of a\n\nText of c']) expect(out).toContain(t);
  });
  it('fails for a package without a text, and for an entry that is no longer needed', () => {
    expect(() => lib.bundledList(angular, {}, [])).toThrow('b has no licence text');
    expect(() => lib.bundledList(angular, { ...extra, z: extra.b }, [])).toThrow('z is in MISSING_TEXTS');
  });
});

describe('notice files inside bundled packages', () => {
  it('finds them, but not in tests and not plain licences or code', () => {
    const yes = ['CopyrightNotice.txt', 'NOTICE', 'THIRD-PARTY-NOTICES.md', 'THIRD-PARTY-LICENSE', 'ThirdPartyNoticeText.txt', 'dist/a.min.js.LICENSE.txt', 'dist/NOTICE.md'];
    expect(lib.noticeFiles([...yes, 'LICENSE', 'LICENSE.txt', 'src/__tests__/suite/NOTICE', 'dist/notice.js', 'README.md'])).toEqual([...yes].sort());
  });
  it('fails for a file that is not included, for a listed file that is gone and for a package that is not installed', () => {
    expect(lib.noticeProblems('a', ['NOTICE'], [{ file: 'NOTICE' }])).toEqual([]);
    expect(lib.noticeProblems('a', ['LICENSE', 'THIRD-PARTY.md'], []).join()).toContain('a has THIRD-PARTY.md');
    expect(lib.noticeProblems('a', ['LICENSE'], [{ file: 'NOTICE' }]).join()).toContain('a no longer has NOTICE');
    expect(lib.noticeProblems('a', null, []).length).toBe(1);
  });
  it('adds each file to its package once, with the note', () => {
    const rule = '-'.repeat(80);
    const angular = `${rule}\nPackage: a\nLicense: "MIT"\n\nText of a\n${rule}\nPackage: a\nLicense: "MIT"\n\nText of a\n${rule}\n`;
    expect(lib.bundledNames(angular)).toEqual(['a']);
    const out = lib.bundledList(angular, {}, [{ name: 'c', inside: 'a', licence: 'MIT', text: 'Text of c', url: 'https://example.test/c', note: 'Note c' }], { a: [{ file: 'NOTICE', note: 'More than we ship.', text: 'Notice of a' }] });
    expect(out.split('a: NOTICE\nMore than we ship.\n\nNotice of a').length).toBe(2);
    expect(out).toContain('Part of a\nNote c\nText from https://example.test/c\n\nText of c');
    expect(() => lib.bundledList(angular, {}, [], { z: [] })).toThrow('z, which is not bundled');
  });
});

describe('source of the FFmpeg core', () => {
  it('is for the served version and names a full commit for every part', () => {
    expect(FFMPEG_CORE_VERSION.startsWith(`${source.version}-`)).toBe(true);
    for (const p of source.parts) expect(p.commit, p.dir).toMatch(/^[0-9a-f]{40}$/);
    for (const flag of ['x264', 'x265', 'libvpx', 'lame', 'theora', 'vorbis', 'opus', 'zlib', 'libwebp', 'freetype2', 'fribidi', 'libass', 'zimg']) expect(source.parts.some((p) => p.dir === flag), flag).toBe(true);
  });
  it('mentions the archive only once it is published', () => {
    expect(lib.sourceText({ ...source, archive: { name: 'n', sha256: 'abc', url: null } })).not.toContain('one archive');
    const published = lib.sourceText({ ...source, archive: { name: 'n', sha256: 'abc', url: 'https://example.test/n' } });
    expect(published).toContain('https://example.test/n\n    sha256 abc');
  });
});

describe('committed notices', () => {
  it('carry the GPL text, the no-warranty note and the way to the source next to FFmpeg', () => {
    const text = read(`src/licences/site/ffmpeg/${FFMPEG_CORE_VERSION}/NOTICE.txt`);
    for (const t of ['GNU GENERAL PUBLIC LICENSE', 'Version 2, June 1991', 'Version 3, 29 June 2007', 'You may use either version', 'WITHOUT ANY WARRANTY', '/licences/ffmpeg-source.txt', 'Independent JPEG Group', 'GNU LIBRARY GENERAL PUBLIC LICENSE', 'GNU LESSER GENERAL PUBLIC LICENSE']) expect(text).toContain(t);
  });
  it('cover the PDF fonts with both licences and without the GPL', () => {
    const text = read(`src/licences/site${list.components.find((c) => c.id === 'pdf-fonts')!.text}`);
    expect(text).toContain('SIL OPEN FONT LICENSE');
    expect(text).toContain('Foxit');
    expect(text).not.toContain('GENERAL PUBLIC LICENSE');
  });
});

describe('licences page styles', () => {
  it('hide the text that is only for screen readers (every component needs its own rule)', () => {
    expect(read('src/app/pages/licences/licences-page.html')).toContain('sr-only');
    expect(read('src/app/pages/licences/licences-page.scss')).toContain('.sr-only { position: absolute;');
  });
});

describe('Liberation font versions', () => {
  const wide = (t: string) => [...t].map((c) => `\0${c}`).join('');
  const node = (globalThis as unknown as { Buffer: { from(t: string, enc: string): Uint8Array } }).Buffer;
  const font = (t: string) => node.from(wide(t), 'latin1');
  it('tells 1.x (GPL) from 2.x (OFL), whose licence text also says "Version 1.1"', () => {
    expect(lib.isLiberation1(font('Version 1.07.4'))).toBe(true);
    expect(lib.isLiberation1(font('Version 2.1.5 Licensed under the SIL Open Font License, Version 1.1'))).toBe(false);
    expect(lib.isLiberation1(font('no version'))).toBe(true);
  });
});
