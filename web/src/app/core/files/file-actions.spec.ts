import { describe, expect, it } from 'vitest';
import { DICTS } from '../i18n/test-dicts';
import { JOBS } from '../search/jobs';
import { TABS } from '../search/tabs';
import { fileActions } from './file-actions';

const ids = (...names: string[]) => fileActions(names.map((name) => ({ name, type: '', size: 10 }))).map((a) => a.id);

describe('fileActions', () => {
  it.each([
    ['song.mp3', ['audio-notes', 'audio-speech', 'audio-convert', 'audio-trim', 'archive-create']],
    ['clip.MP4', ['video-convert', 'video-trim', 'audio-extract', 'audio-speech', 'archive-create']],
    ['old.avi', ['video-convert', 'video-trim', 'audio-extract', 'audio-speech', 'archive-create']],
    ['a.gif', ['video-convert', 'tool-datauri', 'tool-photo', 'archive-create']],
    ['a.png', ['photo-resize', 'tool-image', 'imgedit-crop', 'imgedit-rotate', 'tool-bgremove', 'photo-ocr', 'photo-strip', 'photo-pdf', 'imgedit-icons', 'tool-datauri', 'archive-create']],
    ['a.heic', ['gap-heic', 'archive-create']],
    ['a.pdf', ['pdf-compress', 'pdf-sign', 'pdf-split', 'pdf-fill', 'pdf-text', 'pdf-organize', 'pdf-arrange', 'pdf-redact', 'pdf-merge', 'archive-create']],
    ['a.docx', ['docs-word-pdf', 'docs-word', 'archive-create']],
    ['a.xlsx', ['sheet-csv', 'archive-create']],
    ['a.csv', ['tool-csv', 'sheet-excel', 'tool-data', 'tool-text', 'archive-create']],
    ['a.tsv', ['tool-csv', 'sheet-excel', 'archive-create']],
    ['a.json', ['tool-json', 'tool-types', 'tool-yaml', 'tool-query', 'tool-data', 'tool-format', 'tool-text', 'archive-create']],
    ['a.md', ['tool-text', 'tool-topdf', 'archive-create']],
    ['a.txt', ['tool-text', 'tool-topdf', 'archive-create']],
    ['a.srt', ['tool-subtitles', 'archive-create']],
    ['a.svg', ['tool-svg', 'tool-datauri', 'archive-create']],
    ['a.sqlite', ['tool-sqlite', 'archive-create']],
    ['a.tar.gz', ['archive-open']],
    ['a.py', ['tool-python', 'archive-create']],
    ['a.xyz', ['archive-create']],
    ['constructor', ['archive-create']],
  ])('%s', (name, expected) => expect(ids(name)).toEqual(expected));

  it('several files: PDFs, pictures, exactly two pictures, and a mix', () => {
    expect(ids('a.pdf', 'b.pdf')).toEqual(['pdf-merge', 'archive-create']);
    expect(ids('a.png', 'b.heic', 'c.gif')).toEqual(['photo-pdf', 'tool-batch', 'archive-create']);
    expect(ids('a.png', 'b.jpg')).toEqual(['photo-pdf', 'tool-batch', 'imgedit-compare', 'archive-create']);
    expect(ids('a.png', 'b.pdf')).toEqual(['archive-create']);
    expect(ids('a.png', 'b.svg')).toEqual(['archive-create']);
    expect(ids('a.mp3', 'b.mp3')).toEqual(['archive-create']);
    expect(ids()).toEqual([]);
  });

  it('goes by the type of a file without a known ending', () => {
    const by = (type: string) => fileActions([{ name: 'file', type, size: 1 }])[0].id;
    expect(['application/pdf', 'audio/mpeg', 'video/mp4', 'image/png', 'image/svg+xml', 'text/csv'].map(by)).toEqual(['pdf-compress', 'audio-notes', 'video-convert', 'photo-resize', 'tool-svg', 'tool-csv']);
  });

  it('leaves out tools that take text when the file is too large for them', () => {
    expect(fileActions([{ name: 'a.txt', type: 'text/plain', size: 3_000_000 }]).map((a) => a.id)).toEqual(['archive-create']);
    expect(fileActions([{ name: 'a.csv', type: 'text/csv', size: 3_000_000 }]).map((a) => a.id)).toEqual(['tool-csv', 'sheet-excel', 'archive-create']);
  });

  it('says how the text of a file is opened', () => {
    const mode = (name: string, tool: string) => fileActions([{ name, type: '' }]).find((a) => a.tool === tool)!.mode;
    expect([mode('a.json', 'yaml'), mode('a.yaml', 'yaml'), mode('a.md', 'topdf'), mode('a.txt', 'topdf'), mode('a.txt', 'text')]).toEqual(['json-to-yaml', undefined, 'markdown', 'text', 'count']);
  });

  it('has each action once, on a real tab, with words in every language', () => {
    const files = ['a.mp3', 'a.mp4', 'a.gif', 'a.png', 'a.heic', 'a.pdf', 'a.docx', 'a.xlsx', 'a.csv', 'a.json', 'a.md', 'a.txt', 'a.srt', 'a.svg', 'a.db', 'a.zip', 'a.js'];
    for (const name of files) {
      const all = fileActions([{ name, type: '' }]);
      expect(new Set(all.map((a) => a.id)).size, name).toBe(all.length);
      for (const a of all) {
        const tabs = (TABS as Record<string, object>)[a.tool];
        if (a.mode && tabs) expect(Object.keys(tabs)).toContain(a.mode);
        if (a.job) expect(JOBS.map((j) => j.id)).toContain(a.job);
        for (const [code, dict] of Object.entries(DICTS)) if (dict) expect(dict[a.label], `${code}: ${a.label}`).toBeTruthy();
      }
    }
  });

  it('takes a .ts file for TypeScript, whatever type the system gives it', () => {
    const tools = (size: number) => fileActions([{ name: 'app.ts', type: 'video/mp2t', size }]).map((a) => a.tool);
    expect(tools(500)[0]).toBe('text');
    expect(tools(50_000_000)[0]).toBe('video');
  });

  it('shows ZIP on the ZIP action only', () => {
    const png = (name: string) => ({ name, type: 'image/png' });
    expect(fileActions([png('a.png'), png('b.png')]).map((a) => [a.id, a.glyph]).filter(([, g]) => g)).toEqual([['tool-batch', 'IMG'], ['archive-create', 'ZIP']]);
  });
});
