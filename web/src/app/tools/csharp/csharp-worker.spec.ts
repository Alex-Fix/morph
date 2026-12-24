import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ending } from '../../../../csharp/worker/fatal';
import { ByteText, FileSystem, takeFiles } from '../../../../csharp/worker/leftovers';
import { policyIsStrict, SANDBOX_POLICY, sealInternal, sealScope } from '../../../../csharp/worker/seal';
import { SANDBOX_LIMITS } from '../../core/sandbox/sandbox-model';

/** The parts of the C# workers (web/csharp/worker) that need no .NET. The rest is tested by the gate. */
describe('sealing the worker', () => {
  const fixed = (d: PropertyDescriptor) => sealScope(Object.defineProperty({}, 'secret', { configurable: false, ...d }));
  it('removes what it can and keeps the language', () => {
    const scope: Record<string, unknown> = { fetch: () => 1, somethingNew: {}, Math };
    expect(sealScope(scope)).toEqual([]);
    expect(Object.keys(scope)).toEqual(['Math']);
  });
  it('reports a fixed getter, even one that says undefined', () => {
    expect(fixed({ get: () => fetch })).toEqual(['secret']);
    expect(fixed({ get: () => undefined })).toEqual(['secret']);
    expect(fixed({ set: () => undefined })).toEqual(['secret']);
  });
  it('reports a fixed object or function, and lets a fixed number or undefined be', () => {
    expect(fixed({ value: {} })).toEqual(['secret']);
    expect(fixed({ value: () => 1 })).toEqual(['secret']);
    expect(fixed({ value: 1 })).toEqual([]);
    expect(fixed({ value: undefined })).toEqual([]);
  });
  it('looks at the prototypes too', () => {
    const proto = Object.defineProperty({}, 'secret', { get: () => 1, configurable: false });
    expect(sealScope(Object.create(proto) as object)).toEqual(['secret']);
  });
  it('empties the bridge', () => expect(sealInternal({ dynamicImport: () => 1 })).toEqual([]));
});

describe('the proof of the strict policy', () => {
  const refused = (directive: string) => `Refused to evaluate a string as JavaScript because 'unsafe-eval' or 'trusted-types-eval' is not an allowed source of script in the following Content Security Policy directive: "${directive}".\n`;
  const evalThrows = (error: Error) => vi.stubGlobal('eval', () => { throw error; });
  const blocked = () => Promise.reject(new TypeError('Load failed'));
  const strict = async () => {
    const answer = policyIsStrict();
    await vi.advanceTimersByTimeAsync(2000);
    return answer;
  };
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', blocked);
    vi.stubGlobal('eval', () => 0);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('takes the reported violation (Chrome, Firefox, Safari 27)', async () => {
    const report = (over: object) => Promise.resolve().then(() => self.dispatchEvent(Object.assign(new Event('securitypolicyviolation'), { disposition: 'enforce', originalPolicy: SANDBOX_POLICY, ...over })));
    vi.stubGlobal('fetch', () => (void report({}), blocked()));
    expect(await strict()).toBe(true);
    vi.stubGlobal('fetch', () => (void report({ disposition: 'report' }), blocked()));
    expect(await strict()).toBe(false);
    vi.stubGlobal('fetch', () => (void report({ originalPolicy: "script-src 'self'" }), blocked()));
    expect(await strict()).toBe(false);
  });
  it('goes by the report alone where there is one, whatever eval() says', async () => {
    evalThrows(new EvalError(refused("script-src 'wasm-unsafe-eval'")));
    for (const over of [{ disposition: 'report' }, { originalPolicy: "script-src 'wasm-unsafe-eval'" }]) {
      vi.stubGlobal('fetch', () => {
        setTimeout(() => self.dispatchEvent(Object.assign(new Event('securitypolicyviolation'), { disposition: 'enforce', originalPolicy: SANDBOX_POLICY, ...over })), 100);
        return blocked();
      });
      expect(await strict()).toBe(false);
    }
  });
  it('waits for a slow report', async () => {
    vi.stubGlobal('fetch', () => {
      setTimeout(() => self.dispatchEvent(Object.assign(new Event('securitypolicyviolation'), { disposition: 'enforce', originalPolicy: SANDBOX_POLICY })), 1500);
      return blocked();
    });
    expect(await strict()).toBe(true);
  });
  it('takes the refused eval() where nothing is reported (Safari 26 and older)', async () => {
    evalThrows(new EvalError(refused("script-src 'wasm-unsafe-eval'")));
    expect(await strict()).toBe(true);
  });
  it('is not satisfied by the refused eval() alone', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('')));
    evalThrows(new EvalError(refused("script-src 'wasm-unsafe-eval'")));
    expect(await strict()).toBe(false);
  });
  it('is not satisfied where the site itself can still be fetched', async () => {
    evalThrows(new EvalError(refused("script-src 'wasm-unsafe-eval'")));
    vi.stubGlobal('fetch', (url: string) => (url === 'data:,' ? blocked() : Promise.resolve(new Response(''))));
    expect(await strict()).toBe(false);
  });
  it('is not satisfied while the fetch of its own script gets no answer', async () => {
    evalThrows(new EvalError(refused("script-src 'wasm-unsafe-eval'")));
    vi.stubGlobal('fetch', (url: string) => (url === 'data:,' ? blocked() : new Promise<Response>(() => {})));
    const answer = policyIsStrict();
    await vi.advanceTimersByTimeAsync(4000);
    expect(await answer).toBe(false);
  });
  it('drops the weaker proof when a report arrives while it is being made', async () => {
    evalThrows(new EvalError(refused("script-src 'wasm-unsafe-eval'")));
    vi.stubGlobal('fetch', (url: string) => {
      if (url !== 'data:,') self.dispatchEvent(Object.assign(new Event('securitypolicyviolation'), { disposition: 'report', originalPolicy: SANDBOX_POLICY }));
      return blocked();
    });
    expect(await strict()).toBe(false);
  });
  it.each([
    ["the site's own policy", new EvalError(refused("script-src 'self' 'wasm-unsafe-eval'"))],
    ['a policy that allows more after it', new EvalError(refused("script-src 'wasm-unsafe-eval' 'self'"))],
    ['another kind of error', new Error(refused("script-src 'wasm-unsafe-eval'"))],
    ['an error that names no directive', new EvalError('call to eval() blocked by CSP')],
  ])('refuses %s', async (_, error) => {
    evalThrows(error);
    expect(await strict()).toBe(false);
  });
  it('refuses a worker without any policy, also when the fetch fails', async () => {
    expect(await strict()).toBe(false);
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('')));
    expect(await strict()).toBe(false);
  });
});

describe('how the runtime ended', () => {
  it('does not call an exit or an exception out of memory because much memory was in use', () => {
    expect(ending(3, [], false, true)).toEqual({ memory: false, error: null, exitCode: 3 });
    expect(ending({ name: 'ExitStatus', status: 0 }, [], false, true)).toEqual({ memory: false, error: null, exitCode: 0 });
    expect(ending(1, ['Unhandled Exception:', 'System.Exception: v'], false, true)).toEqual({ memory: false, error: 'System.Exception: v', exitCode: null });
  });
  it('knows real out of memory', () => {
    const memory = { memory: true, error: null, exitCode: null };
    expect(ending(undefined, [], true, false)).toEqual(memory);
    expect(ending(1, ['Unhandled Exception:', 'System.OutOfMemoryException: x'], false, false)).toEqual(memory);
    expect(ending(new Error('memory access out of bounds'), [], false, true)).toEqual(memory);
    expect(ending(new Error('unreachable'), [], false, false)).toEqual({ memory: false, error: 'unreachable', exitCode: null });
  });
});

describe('what a program leaves behind', () => {
  it('turns raw bytes into lines, also when a character is split', () => {
    const t = new ByteText();
    const out = [...new TextEncoder().encode('é\nab')].map((b) => t.add(b)).filter(Boolean);
    expect([...out, t.take(), t.take()]).toEqual(['é\n', 'ab', '']);
    t.add(0xc3);
    expect(t.take()).toBe('');
    t.add(0xa9);
    expect(t.take()).toBe('é');
    expect(t.add('x')).toBe('');
  });
  const fs = (files: Record<string, { size?: number; dir?: boolean; broken?: boolean }>): FileSystem => ({
    readdir: () => ['.', '..', ...Object.keys(files)],
    lstat: (p) => ({ mode: files[p.slice(5)].dir ? 0 : 1, size: files[p.slice(5)].size ?? 1 }),
    isFile: (m) => m === 1,
    readFile: (p) => { if (files[p.slice(5)].broken) throw new Error('x'); return new Uint8Array(1); },
  });
  it('takes the files within the limits, and counts the others', () => {
    const r = takeFiles(fs({ b: {}, a: {}, folder: { dir: true }, big: { size: SANDBOX_LIMITS.maxOutputFileBytes + 1 }, broken: { broken: true } }));
    expect([r.files.map((f) => f.name), r.skipped]).toEqual([['a', 'b'], 2]);
    expect(takeFiles({ ...fs({}), readdir: () => { throw new Error('gone'); } })).toEqual({ files: [], skipped: 0 });
  });
});

describe('the .NET version', () => {
  it('is the same in web/csharp/global.json, the image build and the lock files', async () => {
    const name = 'node:fs';
    const { readFileSync } = (await import(/* @vite-ignore */ name)) as { readFileSync(p: string, enc: string): string };
    const { sdk } = JSON.parse(readFileSync('csharp/global.json', 'utf8')) as { sdk: { version: string; rollForward: string } };
    expect(sdk.rollForward).toBe('disable');
    expect(readFileSync('Dockerfile', 'utf8')).toContain(`dotnet/sdk:${sdk.version}-alpine`);
    expect(readFileSync('../.github/workflows/ci.yml', 'utf8')).toContain('global-json-file: web/csharp/global.json');
    const pack = (JSON.parse(readFileSync('csharp/packs.json', 'utf8')) as Record<string, { version: string }>)['Microsoft.NETCore.App.Runtime.Mono.browser-wasm'];
    for (const host of ['compiler', 'runner']) expect(readFileSync(`csharp/${host}/packages.lock.json`, 'utf8')).toContain(`"resolved": "${pack.version}"`);
  });
});
