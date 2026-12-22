import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { CHROME_RUNTIME, ChromeRuntime, ExtensionBridge } from './extension-bridge';
import { CHROME_STORE_ID, DEV_EXTENSION_ID, EXTENSION_IDS, acceptedExtensionIds, defaultExtensionIds } from './extension-ids';
import { SHARED_LOAD } from './shared-load';

const A = 'abcdefghijklmnopabcdefghijklmnop';
const B = 'ponmlkjihgfedcbaponmlkjihgfedcba';

function bridge(runtime: ChromeRuntime | null, ids: string[] = [A, B], shared = false) {
  TestBed.configureTestingModule({ providers: [{ provide: CHROME_RUNTIME, useValue: runtime }, { provide: EXTENSION_IDS, useValue: ids }, { provide: SHARED_LOAD, useValue: shared }] });
  return TestBed.inject(ExtensionBridge);
}

describe('ExtensionBridge', () => {
  it('reports no extension where chrome.runtime is missing', async () => {
    const b = bridge(null);
    expect(b.available).toBe(false);
    expect(await b.take('abcDEF0123456789_-xyz')).toEqual({ status: 'no-extension' });
  });

  it('sends no message of any kind on a page loaded with shared text in its address', async () => {
    const sendMessage = vi.fn((_id: string, _m: unknown, cb: (r?: unknown) => void) => cb({ ok: true, v: 1 }));
    const b = bridge({ sendMessage }, [A, B], true);
    expect(b.silent).toBe(true);
    await b.syncTools(['json'], ['hash']);
    expect(await b.isPresent()).toBe(false);
    expect(await b.take('abcDEF0123456789_-xyz')).toEqual({ status: 'no-extension' });
    expect(await b.putBack(A, 'abcDEF0123456789_-xyz', 'result')).toEqual({ status: 'no-extension' });
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('sends nothing while the current address holds shared text', async () => {
    const before = location.href;
    history.replaceState(null, '', '/open?text=x');
    try {
      const sendMessage = vi.fn();
      await bridge({ sendMessage }).syncTools(['json'], []);
      expect(sendMessage).not.toHaveBeenCalled();
    } finally {
      history.replaceState(null, '', before);
    }
  });

  it('sends the protocol request to the first id and validates the answer', async () => {
    const sendMessage = vi.fn((_id: string, _m: unknown, cb: (r?: unknown) => void) => cb({ ok: true, v: 1, kind: 'text', text: 'hi' }));
    const r = await bridge({ sendMessage }).take('abcDEF0123456789_-xyz');
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith(A, { v: 1, type: 'morph.take', id: 'abcDEF0123456789_-xyz' }, expect.any(Function));
    expect(r).toEqual({ status: 'answered', extId: A, parsed: { ok: true, arrival: { kind: 'text', text: 'hi', tool: undefined, host: undefined } } });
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

  describe('putBack', () => {
    const PB = 'P'.repeat(22);

    it('asks only the extension that gave the text, with the one-time id and the text', async () => {
      const sendMessage = vi.fn((_id: string, _m: unknown, cb: (r?: unknown) => void) => cb({ ok: true, v: 1 }));
      const r = await bridge({ sendMessage }).putBack(B, PB, 'RESULT');
      expect(sendMessage).toHaveBeenCalledTimes(1);
      expect(sendMessage).toHaveBeenCalledWith(B, { v: 1, type: 'morph.putback', id: PB, text: 'RESULT' }, expect.any(Function));
      expect(r).toEqual({ status: 'answered', parsed: { ok: true } });
    });

    it('never sends to an id that is not on the accepted list', async () => {
      const sendMessage = vi.fn();
      const r = await bridge({ sendMessage }, [A]).putBack(B, PB, 'x');
      expect(r).toEqual({ status: 'no-extension' });
      expect(sendMessage).not.toHaveBeenCalled();
    });

    it('reports failures by name and an unknown or missing answer as unsupported or no-extension', async () => {
      const answer = (v: unknown) => bridge({ sendMessage: (_i, _m, cb) => cb(v) }).putBack(A, PB, 'x');
      expect(await answer({ ok: false, v: 1, error: 'changed' })).toEqual({ status: 'answered', parsed: { ok: false, error: 'changed' } });
      TestBed.resetTestingModule();
      expect(await answer({ ok: false, v: 1, error: 'weird' })).toEqual({ status: 'answered', parsed: { ok: false, error: 'unsupported' } });
      TestBed.resetTestingModule();
      expect(await answer({ hello: 1 })).toEqual({ status: 'answered', parsed: { ok: false, error: 'unsupported' } });
      TestBed.resetTestingModule();
      const dead: ChromeRuntime = { sendMessage: (_i, _m, cb) => { dead.lastError = { message: 'gone' }; cb(undefined); } };
      expect(await bridge(dead).putBack(A, PB, 'x')).toEqual({ status: 'no-extension' });
    });
  });

  describe('syncTools', () => {
    it('sends the ids, and only the ids, to every accepted extension', async () => {
      const sendMessage = vi.fn((_id: string, _m: unknown, cb: (r?: unknown) => void) => cb({ ok: true, v: 1 }));
      await bridge({ sendMessage }).syncTools(['json', 'pdf'], ['hash']);
      expect(sendMessage).toHaveBeenCalledTimes(2);
      expect(sendMessage).toHaveBeenCalledWith(A, { v: 1, type: 'morph.tools', pinned: ['json', 'pdf'], recent: ['hash'] }, expect.any(Function));
      expect(sendMessage).toHaveBeenCalledWith(B, { v: 1, type: 'morph.tools', pinned: ['json', 'pdf'], recent: ['hash'] }, expect.any(Function));
    });

    it('does nothing without chrome.runtime and survives an extension that is not there', async () => {
      await bridge(null).syncTools(['json'], []);
      TestBed.resetTestingModule();
      const dead: ChromeRuntime = { sendMessage: (_i, _m, cb) => { dead.lastError = { message: 'gone' }; cb(undefined); } };
      await expect(bridge(dead).syncTools(['json'], [])).resolves.toBeUndefined();
    });
  });

  describe('with the ids of a production build', () => {
    it('asks only the store id to take, to put back and to keep the tool lists, never the development id', async () => {
      const asked: string[] = [];
      const sendMessage = vi.fn((id: string, _m: unknown, cb: (r?: unknown) => void) => {
        asked.push(id);
        cb({ ok: false, v: 1, error: 'gone' });
      });
      const b = bridge({ sendMessage }, acceptedExtensionIds(defaultExtensionIds(false)));
      expect(b.available).toBe(true);
      await b.take('abcDEF0123456789_-xyz');
      await b.putBack(CHROME_STORE_ID, 'abcDEF0123456789_-xyz', 'result');
      await b.syncTools(['json'], []);
      expect(asked).toEqual([CHROME_STORE_ID, CHROME_STORE_ID, CHROME_STORE_ID]);
      // A put-back aimed at the development id sends nothing at all.
      expect(await b.putBack(DEV_EXTENSION_ID, 'abcDEF0123456789_-xyz', 'result')).toEqual({ status: 'no-extension' });
      expect(sendMessage).toHaveBeenCalledTimes(3);
    });
  });
});
