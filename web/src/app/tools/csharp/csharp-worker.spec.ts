import { describe, expect, it } from 'vitest';
import { ending } from '../../../../csharp/worker/fatal';
import { ByteText, FileSystem, takeFiles } from '../../../../csharp/worker/leftovers';
import { sealInternal, sealScope } from '../../../../csharp/worker/seal';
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
