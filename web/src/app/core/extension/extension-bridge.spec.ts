import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { CHROME_RUNTIME, ChromeRuntime, ExtensionBridge } from './extension-bridge';
import { EXTENSION_IDS } from './extension-ids';

const A = 'abcdefghijklmnopabcdefghijklmnop';
const B = 'ponmlkjihgfedcbaponmlkjihgfedcba';

function bridge(runtime: ChromeRuntime | null, ids: string[] = [A, B]) {
  TestBed.configureTestingModule({ providers: [{ provide: CHROME_RUNTIME, useValue: runtime }, { provide: EXTENSION_IDS, useValue: ids }] });
  return TestBed.inject(ExtensionBridge);
}

describe('ExtensionBridge', () => {
  it('reports no extension where chrome.runtime is missing', async () => {
    const b = bridge(null);
    expect(b.available).toBe(false);
    expect(await b.take('abcDEF0123456789_-xyz')).toEqual({ status: 'no-extension' });
  });

  it('sends the protocol request to the first id and validates the answer', async () => {
    const sendMessage = vi.fn((_id: string, _m: unknown, cb: (r?: unknown) => void) => cb({ ok: true, v: 1, kind: 'text', text: 'hi' }));
    const r = await bridge({ sendMessage }).take('abcDEF0123456789_-xyz');
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith(A, { v: 1, type: 'morph.take', id: 'abcDEF0123456789_-xyz' }, expect.any(Function));
    expect(r).toEqual({ status: 'answered', parsed: { ok: true, arrival: { kind: 'text', text: 'hi', tool: undefined, host: undefined } } });
  });

  it('tries the next id when one is not there (lastError, throw) and uses the first that answers', async () => {
    const rt: ChromeRuntime = {
      lastError: undefined,
      sendMessage(id, _m, cb) {
        if (id === A) { rt.lastError = { message: 'Could not establish connection' }; cb(undefined); rt.lastError = undefined; return; }
        cb({ ok: false, v: 1, error: 'gone' });
      },
    };
    expect(await bridge(rt).take('abcDEF0123456789_-xyz')).toEqual({ status: 'answered', parsed: { ok: false, error: 'gone' } });
    const throwing: ChromeRuntime = { sendMessage: vi.fn(() => { throw new Error('bad id'); }) };
    TestBed.resetTestingModule();
    expect(await bridge(throwing).take('abcDEF0123456789_-xyz')).toEqual({ status: 'no-extension' });
    expect(throwing.sendMessage).toHaveBeenCalledTimes(2);
  });

  it('continues to the next id on gone and returns the content of the one that has it', async () => {
    const calls: string[] = [];
    const sendMessage = vi.fn((id: string, _m: unknown, cb: (r?: unknown) => void) => {
      calls.push(id);
      cb(id === A ? { ok: false, v: 1, error: 'gone' } : { ok: true, v: 1, kind: 'text', text: 'hi' });
    });
    const r = await bridge({ sendMessage }).take('abcDEF0123456789_-xyz');
    expect(calls).toEqual([A, B]);
    expect(r).toMatchObject({ status: 'answered', parsed: { ok: true } });
  });

  it('returns gone only when no extension answers positively', async () => {
    const gone = vi.fn((_i: string, _m: unknown, cb: (r?: unknown) => void) => cb({ ok: false, v: 1, error: 'gone' }));
    expect(await bridge({ sendMessage: gone }).take('abcDEF0123456789_-xyz')).toEqual({ status: 'answered', parsed: { ok: false, error: 'gone' } });
    expect(gone).toHaveBeenCalledTimes(2);
    // One says gone, the other is not installed: still gone (an extension did answer).
    TestBed.resetTestingModule();
    const mixed: ChromeRuntime = {
      lastError: undefined,
      sendMessage(id, _m, cb) {
        if (id === B) { mixed.lastError = { message: 'Could not establish connection' }; cb(undefined); mixed.lastError = undefined; return; }
        cb({ ok: false, v: 1, error: 'gone' });
      },
    };
    expect(await bridge(mixed).take('abcDEF0123456789_-xyz')).toEqual({ status: 'answered', parsed: { ok: false, error: 'gone' } });
  });

  it('does not continue after a definite failure such as too_large', async () => {
    const sendMessage = vi.fn((_i: string, _m: unknown, cb: (r?: unknown) => void) => cb({ ok: false, v: 1, error: 'too_large' }));
    expect(await bridge({ sendMessage }).take('abcDEF0123456789_-xyz')).toEqual({ status: 'answered', parsed: { ok: false, error: 'too_large' } });
    expect(sendMessage).toHaveBeenCalledTimes(1);
  });

  it('turns a malformed answer into unsupported', async () => {
    const r = await bridge({ sendMessage: (_i, _m, cb) => cb({ hello: 1 }) }).take('abcDEF0123456789_-xyz');
    expect(r).toEqual({ status: 'answered', parsed: { ok: false, error: 'unsupported' } });
  });
});
