import { describe, expect, it, vi } from 'vitest';
import { hasWasmSimd } from '../../core/sandbox/wasm-simd';
import { fatalReason, isOutOfMemory } from '../../../../csharp/worker/fatal';
import { ENGINE_URL, parseEngine } from './csharp-assets';
import { ERR, FAILURE_KINDS, LIMITS } from './csharp-model';
import { failureKind, parseCompiled, parseRun, startFailure, statsError } from './csharp-protocol';

const bytes = new Uint8Array([1]);
const RAN = { type: 'ran', result: { ms: 1, error: null, value: null, exitCode: null }, files: [], skipped: 0, truncated: false, wasmMb: 80 };
const ENDED = { type: 'ended', memory: false, error: null, exitCode: null, truncated: false, wasmMb: 80 };

describe('engine.json', () => {
  const file = { name: 'a.wasm', size: 3, integrity: 'sha256-x' };
  const good = { version: '0123456789abcdef', files: [file], compiler: ['a.wasm'], runner: ['a.wasm'] };
  it('gives the folder and the files', () => {
    const e = parseEngine(good)!;
    expect(ENGINE_URL).toBe('/csharp/engine.json');
    expect(e.base).toBe('/csharp/0123456789abcdef/');
    expect([...e.files.keys()]).toEqual(['a.wasm']);
  });
  it.each([
    ['no object', 'x'], ['null', null],
    ['a version that is a path', { ...good, version: '../../evil' }],
    ['a file name with a folder', { ...good, files: [{ ...file, name: '../a.wasm' }] }],
    ['a file without a hash', { ...good, files: [{ ...file, integrity: '' }] }],
    ['a host that names an unknown file', { ...good, runner: ['b.wasm'] }],
    ['an empty host', { ...good, compiler: [] }],
  ])('refuses %s', (_n, data) => expect(parseEngine(data)).toBeNull());
});

describe('the compile answer', () => {
  it('hands over a program', () => {
    expect(parseCompiled({ type: 'compiled', result: { ok: true, mode: 'script' }, dll: bytes, pdb: bytes })).toEqual({ op: 'compiled', program: { dll: bytes, pdb: bytes, script: true } });
    expect(parseCompiled({ type: 'compiled', result: { ok: true, mode: 'program' }, dll: bytes, pdb: bytes })).toMatchObject({ program: { script: false } });
  });
  it('writes errors with line and column', () => {
    const diagnostics = [{ line: 2, col: 9, id: 'CS1002', message: '; expected' }, { line: 3, col: 1, id: 'CS0103', message: 'no x' }];
    expect(parseCompiled({ type: 'compiled', result: { ok: false, diagnostics } })).toEqual({ op: 'errors', text: 'line 2, col 9: error CS1002: ; expected\nline 3, col 1: error CS0103: no x' });
  });
  it('limits the number of errors', () => {
    const diagnostics = Array.from({ length: 500 }, () => ({ line: 1, col: 1, id: 'CS1', message: 'm' }));
    const r = parseCompiled({ type: 'compiled', result: { ok: false, diagnostics } });
    expect(r?.op === 'errors' && r.text.split('\n')).toHaveLength(LIMITS.maxDiagnostics);
  });
  it.each([null, 'x', { type: 'failed', error: 'x' }, { type: 'compiled' }, { type: 'compiled', result: { ok: true }, dll: 'x', pdb: bytes }, { type: 'compiled', result: { ok: false, diagnostics: [] } }])('refuses %j', (d) => expect(parseCompiled(d)).toBeNull());
});

describe('the run answer', () => {
  it('reads value, exit code and files', () => {
    const r = parseRun({ ...RAN, result: { ...RAN.result, value: '42', exitCode: 3 }, files: [{ name: 'a.txt', data: new ArrayBuffer(2) }], skipped: 1 })!;
    expect(r).toMatchObject({ status: 'ok', value: '42', exitCode: 3, skippedFiles: 1, truncated: false });
    expect(r.files.map((f) => [f.name, f.blob.size, f.blob.type])).toEqual([['a.txt', 2, 'application/octet-stream']]);
  });
  it('tells an exception, an ended runtime, memory and a plain exit apart', () => {
    expect(parseRun({ ...RAN, result: { ...RAN.result, error: 'System.Exception: x' } })).toMatchObject({ status: 'error', error: 'System.Exception: x' });
    expect(parseRun({ ...ENDED, error: 'StackOverflowException' })).toMatchObject({ status: 'ended', error: 'StackOverflowException' });
    expect(parseRun({ ...ENDED, memory: true, error: 'x' })).toMatchObject({ status: 'memory' });
    expect(parseRun({ ...ENDED, exitCode: 7 })).toMatchObject({ status: 'ok', exitCode: 7 });
    expect(parseRun({ ...ENDED, exitCode: 0, files: [{ name: 'a.txt', data: new ArrayBuffer(2) }], skipped: 1 })).toMatchObject({ status: 'ok', skippedFiles: 1, files: [{ name: 'a.txt' }] });
  });
  it('keeps forged answers within limits', () => {
    expect(parseRun({ type: 'ran', result: '<b>' })).toBeNull();
    expect(parseRun({ type: 'compiled' })).toBeNull();
    const r = parseRun({ ...RAN, result: { error: 5, value: 'x'.repeat(1e6), exitCode: 'x' }, files: [{ name: '../../a', data: new ArrayBuffer(1) }, { name: 'b', data: 'text' }], skipped: -4 })!;
    expect(r.error).toBeUndefined();
    expect(r.exitCode).toBeUndefined();
    expect(r.value!.length).toBeLessThan(LIMITS.maxValueChars + 200);
    expect(r.files).toHaveLength(1);
    expect(r.files[0].name).not.toMatch(/[/\\]/);
    expect(r.skippedFiles).toBe(1);
  });
});

describe('failures', () => {
  it('have a text each, and only fixed names reach the statistics', () => {
    for (const k of FAILURE_KINDS) expect(ERR[k].length).toBeGreaterThan(10);
    expect(failureKind('worker_crash')).toBe('engine_crash');
    expect(failureKind('my secret text')).toBe('unexpected');
    expect(startFailure('no_simd')).toBe('not_supported');
    expect(startFailure('policy_missing')).toBe('load_failed');
    expect(FAILURE_KINDS.map(statsError)).toEqual(['engine_crash', 'engine_crash', 'engine_crash', 'not_supported', 'load_failed', 'engine_crash', 'engine_crash']);
  });
});

describe('why .NET ended', () => {
  it('finds the reason and leaves the stack out', () => {
    expect(fatalReason(['[MONO] Unhandled Exception:', '[MONO] System.Exception: boom', '   at A.B()'])).toBe('System.Exception: boom');
    expect(fatalReason(['Process terminated.', 'my message', '   at X'])).toBe('my message');
    expect(fatalReason(['just a line'])).toBeNull();
  });
  it('knows the last words of the garbage collector', () => {
    expect(isOutOfMemory('Error: Garbage collector could not allocate 16384u bytes of memory for major heap section.')).toBe(true);
    expect(isOutOfMemory('System.OutOfMemoryException')).toBe(false);
  });
  it('finds what .NET needs of WebAssembly where it exists', () => expect(hasWasmSimd()).toBe(true));
  it.each([['SIMD', 0xfd], ['exception handling', 0x1f]])('a browser without %s cannot run .NET', (_, opcode) => {
    const validate = vi.spyOn(WebAssembly, 'validate').mockImplementation((code) => !(code as Uint8Array).includes(opcode));
    expect(hasWasmSimd()).toBe(false);
    validate.mockRestore();
  });
});
