import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FileHandoff } from '../files/file-handoff';
import { Handoff } from '../handoff/handoff';
import { StatsService } from '../stats/stats.service';
import { ExtensionArrival } from './extension-arrival';
import { ExtensionBridge, PutbackResult } from './extension-bridge';

describe('ExtensionArrival', () => {
  const navigate = vi.fn(() => Promise.resolve(true));
  const record = vi.fn(() => Promise.resolve());
  const putBack = vi.fn<(...a: unknown[]) => Promise<PutbackResult>>(() => Promise.resolve({ status: 'answered', parsed: { ok: true } }));
  let arrival: ExtensionArrival;
  beforeEach(() => {
    navigate.mockClear();
    record.mockClear();
    putBack.mockClear();
    TestBed.configureTestingModule({ providers: [{ provide: Router, useValue: { navigate, url: '/open' } }, { provide: StatsService, useValue: { record } }, { provide: ExtensionBridge, useValue: { putBack } }] });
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

  it('names only the kind of guess when the suggested tool was taken, never the content', () => {
    arrival.receive({ kind: 'text', text: 'SGVsbG8gc2VjcmV0IHRleHQ=', host: 'private.example' });
    arrival.open({ tool: 'hash', mode: 'base64-decode' }, false, 'base64');
    const report = record.mock.calls[0] as unknown as [Record<string, unknown>];
    expect(report[0]).toEqual({ tool: 'hash', converter: 'extension-suggest-base64', inputExt: 'txt', sizeBytes: 0 });
    expect(JSON.stringify(report)).not.toContain('SGVs');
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

  describe('put result back', () => {
    const PB = 'P'.repeat(22);
    const EXT = 'abcdefghijklmnopabcdefghijklmnop';
    const fromField = () => { arrival.receive({ kind: 'text', text: 'abc', putback: PB }, EXT); arrival.open({ tool: 'json' }); };

    it('keeps the id in memory only when the text came from a field and the extension is known', () => {
      arrival.receive({ kind: 'text', text: 'abc', putback: PB }, EXT);
      expect(arrival.held()?.putback).toEqual({ id: PB, extId: EXT });
      arrival.receive({ kind: 'text', text: 'abc', putback: PB });
      expect(arrival.held()?.putback).toBeUndefined();
      arrival.receive({ kind: 'text', text: 'abc' }, EXT);
      expect(arrival.held()?.putback).toBeUndefined();
      arrival.receive({ kind: 'image', mime: 'image/png', bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]), name: 'a.png' }, EXT);
      expect(arrival.held()?.putback).toBeUndefined();
    });

    it('sends the result to the extension that gave the text, once, and records only a content-free event', async () => {
      fromField();
      await arrival.putBack('RESULT secret');
      expect(putBack).toHaveBeenCalledWith(EXT, PB, 'RESULT secret');
      expect(arrival.putbackStatus()).toEqual({ s: 'done' });
      expect(arrival.held()?.putback).toBeUndefined();
      const report = record.mock.calls.at(-1) as unknown as [Record<string, unknown>];
      expect(report[0]).toEqual({ tool: 'json', converter: 'extension-putback', inputExt: 'txt', sizeBytes: 0 });
      expect(JSON.stringify(report)).not.toMatch(/secret|RESULT/);
      await arrival.putBack('again');
      expect(putBack).toHaveBeenCalledTimes(1);
    });

    it.each(['gone', 'changed', 'unsupported'] as const)('%s: shows it, writes nothing, and the id is used up', async (error) => {
      putBack.mockResolvedValueOnce({ status: 'answered', parsed: { ok: false, error } });
      fromField();
      await arrival.putBack('x');
      expect(arrival.putbackStatus()).toEqual({ s: 'error', error });
      expect(arrival.held()?.putback).toBeUndefined();
      expect(record).toHaveBeenCalledTimes(1); // only the handoff event
    });

    it('inactive keeps the id so the person can go back to the page and try again', async () => {
      putBack.mockResolvedValueOnce({ status: 'answered', parsed: { ok: false, error: 'inactive' } });
      fromField();
      await arrival.putBack('x');
      expect(arrival.putbackStatus()).toEqual({ s: 'error', error: 'inactive' });
      expect(arrival.held()?.putback).toEqual({ id: PB, extId: EXT });
      await arrival.putBack('x');
      expect(arrival.putbackStatus()).toEqual({ s: 'done' });
    });

    it('an extension that does not answer is reported as unsupported', async () => {
      putBack.mockResolvedValueOnce({ status: 'no-extension' });
      fromField();
      await arrival.putBack('x');
      expect(arrival.putbackStatus()).toEqual({ s: 'error', error: 'unsupported' });
    });

    it('refuses an empty or over-5 MB result without asking the extension', async () => {
      fromField();
      await arrival.putBack('');
      expect(putBack).not.toHaveBeenCalled();
      await arrival.putBack('a'.repeat(5_000_001));
      expect(putBack).not.toHaveBeenCalled();
      expect(arrival.putbackStatus()).toEqual({ s: 'error', error: 'too_large' });
      expect(arrival.held()?.putback).toBeDefined();
    });

    it('does nothing when the text did not come from a field, and dismiss forgets the id', async () => {
      arrival.receive({ kind: 'text', text: 'abc' }, EXT);
      await arrival.putBack('x');
      expect(putBack).not.toHaveBeenCalled();
      fromField();
      arrival.dismiss();
      await arrival.putBack('x');
      expect(putBack).not.toHaveBeenCalled();
      expect(arrival.putbackStatus()).toEqual({ s: 'idle' });
    });
  });
});
