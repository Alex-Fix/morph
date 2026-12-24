import { describe, expect, it } from 'vitest';
import { extensionOf, guardExtensions, imageExtensionOf, knownExt } from './known-ext';

describe('known extensions', () => {
  it('extensionOf keeps known extensions and nothing else of a file name', () => {
    expect(extensionOf('My Secret Report.CSV')).toBe('csv');
    expect(extensionOf('backup.tar.gz')).toBe('gz');
    expect(extensionOf('secret')).toBe('none');
    for (const name of ['Letter to Mr.Smith', 'a.passwd1', '.secret', 'x.', 'a.my plan', 'a.constructor', 'x.ąę']) expect(extensionOf(name)).toBe('other');
  });

  it('imageExtensionOf keeps image extensions only', () => {
    expect(imageExtensionOf('a.b.JPEG')).toBe('jpeg');
    for (const name of ['secret', 'png', 'IMG.smith', 'scan.pdf', '']) expect(imageExtensionOf(name)).toBe('img');
  });

  it('knownExt takes a fallback', () => {
    expect(knownExt('mov', 'unknown')).toBe('mov');
    expect(knownExt('smith', 'unknown')).toBe('unknown');
  });

  it('guardExtensions cleans the converter of audio and video, and leaves fixed converters alone', () => {
    const run = (tool: string, converter: string, inputExt = 'txt') => guardExtensions({ tool, converter, inputExt }).converter;
    expect(run('video', 'mov-to-mp4')).toBe('mov-to-mp4');
    expect(run('video', 'smith-to-gif')).toBe('unknown-to-gif');
    expect(run('audio', 'smith-to-mp3')).toBe('unknown-to-mp3');
    expect(run('audio', 'wav-to-wav-copy')).toBe('wav-to-wav-copy');
    expect(run('audio', 'transcribe-tiny')).toBe('transcribe-tiny');
    expect(run('qr', 'text-to-png')).toBe('text-to-png');
    expect(run('markdown', 'html-to-markdown')).toBe('html-to-markdown');
  });
});
