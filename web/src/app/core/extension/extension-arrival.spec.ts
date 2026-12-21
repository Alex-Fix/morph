import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FileHandoff } from '../files/file-handoff';
import { Handoff } from '../handoff/handoff';
import { StatsService } from '../stats/stats.service';
import { ExtensionArrival } from './extension-arrival';

describe('ExtensionArrival', () => {
  const navigate = vi.fn(() => Promise.resolve(true));
  const record = vi.fn(() => Promise.resolve());
  let arrival: ExtensionArrival;
  beforeEach(() => {
    navigate.mockClear();
    record.mockClear();
    TestBed.configureTestingModule({ providers: [{ provide: Router, useValue: { navigate } }, { provide: StatsService, useValue: { record } }] });
    arrival = TestBed.inject(ExtensionArrival);
  });

  it('hands text to the tool once, in memory, and replaces the Open page in the history', () => {
    arrival.receive({ kind: 'text', text: '{"a":1}', host: 'example.com' });
    expect(arrival.open({ tool: 'hash', mode: 'jwt' }, true)).toBe(true);
    expect(navigate).toHaveBeenCalledWith(['/', 'hash'], { replaceUrl: true });
    const handoff = TestBed.inject(Handoff);
    expect(handoff.take('json')).toBeNull();
    expect(handoff.take('hash')).toEqual({ text: '{"a":1}', mode: 'jwt' });
    expect(handoff.take('hash')).toBeNull();
    expect(arrival.held()?.opened).toEqual({ tool: 'hash', mode: 'jwt' });
  });

  it('hands an image to the tool as a file, once, with the mode', () => {
    arrival.receive({ kind: 'image', mime: 'image/png', bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]), name: 'a.png' });
    expect(arrival.open({ tool: 'photo', mode: 'ocr' }, true)).toBe(true);
    const files = TestBed.inject(FileHandoff);
    const got = files.takeWithMode('photo');
    expect(got?.mode).toBe('ocr');
    expect(got?.files[0].name).toBe('a.png');
    expect(got?.files[0].type).toBe('image/png');
    expect(files.takeWithMode('photo')).toBeNull();
    expect(files.held()).toEqual([]);
  });

  it('accepts text up to 5 MB although the tool-to-tool limit is lower', () => {
    arrival.receive({ kind: 'text', text: 'a'.repeat(3_000_000) });
    expect(arrival.open({ tool: 'json' })).toBe(true);
    expect(TestBed.inject(Handoff).take('json')?.text.length).toBe(3_000_000);
  });

  it('records a content-free event: tool, kind, size band, no host or content', () => {
    arrival.receive({ kind: 'text', text: 'secret text '.repeat(1000), host: 'private.example' });
    arrival.open({ tool: 'json' });
    expect(record).toHaveBeenCalledTimes(1);
    const report = record.mock.calls[0] as unknown as [Record<string, unknown>];
    expect(report[0]).toEqual({ tool: 'json', converter: 'extension-handoff', inputExt: 'txt', sizeBytes: 4096 });
    expect(JSON.stringify(report)).not.toMatch(/secret|private/);
  });

  it('dismiss also drops text that no tool has taken yet', () => {
    arrival.receive({ kind: 'text', text: 'hello' });
    arrival.open({ tool: 'json' });
    arrival.dismiss();
    expect(TestBed.inject(Handoff).take('json')).toBeNull();
  });

  it('forgets everything on dismiss', () => {
    arrival.receive({ kind: 'image', mime: 'image/png', bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]), name: 'a.png' });
    arrival.dismiss();
    expect(arrival.held()).toBeNull();
    expect(arrival.open({ tool: 'photo' })).toBe(false);
  });
});
