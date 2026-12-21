import { describe, expect, it } from 'vitest';
import { EXAMPLES } from './python-examples';
import { clip, missingModule, trimTraceback } from './python-errors';
import { acceptDataFiles, dataFileName } from './python-files';
import { blockPackageLoading, lockdownScope, REMOVED_GLOBALS, safeGlobals } from './python-lockdown';
import { LIMITS } from './python-model';
import { formatBytes, formatSeconds } from './python-format';
import { OutputBatcher, OutputLog, parseWorkerEvent } from './python-output';
import { asEngineFailure, ERR } from './python-engine';
import { PythonError } from './python-model';
import { BLOCKED_MODULES, RUNNER_PY } from './python-scripts';
import { StdinFeeder, stdinLines } from './python-stdin';
import { DEFAULT_TIME_LIMIT, parseTimeLimit, TIME_LIMITS } from './python-time-limit';

describe('time limit', () => {
  it('defaults to 30 seconds', () => {
    expect(parseTimeLimit(undefined)).toBe(30_000);
    expect(parseTimeLimit('')).toBe(30_000);
    expect(parseTimeLimit('banana')).toBe(30_000);
    expect(parseTimeLimit('-5')).toBe(30_000);
    expect(parseTimeLimit(DEFAULT_TIME_LIMIT)).toBe(30_000);
  });
  it('knows every offered choice, up to 5 minutes, and "off"', () => {
    expect(TIME_LIMITS.map((l) => parseTimeLimit(l.id))).toEqual([5_000, 10_000, 30_000, 60_000, 300_000, 0]);
    expect(parseTimeLimit('OFF')).toBe(0);
    expect(parseTimeLimit(60)).toBe(60_000);
    expect(Math.max(...TIME_LIMITS.map((l) => l.seconds))).toBe(300);
  });
});

describe('stdin', () => {
  it('splits into lines, ignoring one final line break', () => {
    expect(stdinLines('')).toEqual([]);
    expect(stdinLines('a')).toEqual(['a']);
    expect(stdinLines('a\nb\n')).toEqual(['a', 'b']);
    expect(stdinLines('a\n\nb')).toEqual(['a', '', 'b']);
    expect(stdinLines('a\r\nb\rc')).toEqual(['a', 'b', 'c']);
    expect(stdinLines('\n')).toEqual(['']);
  });
  it('feeds one line per call and then ends', () => {
    const f = new StdinFeeder('1\n2');
    expect([f.next(), f.next(), f.next(), f.next()]).toEqual(['1', '2', null, null]);
  });
});

describe('OutputBatcher', () => {
  const make = (limit = 1000) => {
    let t = 0;
    const clock = { now: () => t, set: (v: number) => (t = v) };
    return { clock, b: new OutputBatcher(clock.now, limit, 3, 50, 100) };
  };
  it('posts the first writes at once, so the last line survives a hang', () => {
    const { b } = make();
    expect(b.write('out', 'a\n')).toEqual([{ stream: 'out', text: 'a\n' }]);
    expect(b.write('out', 'b\n')).toEqual([{ stream: 'out', text: 'b\n' }]);
  });
  it('collects a burst and posts it when the window is over', () => {
    const { b, clock } = make();
    for (let i = 0; i < 3; i++) b.write('out', 'x');
    expect(b.write('out', 'y')).toEqual([]);
    expect(b.write('out', 'z')).toEqual([]);
    clock.set(60);
    expect(b.write('out', '!')).toEqual([{ stream: 'out', text: 'yz!' }]);
  });
  it('posts early when much text is waiting, and flushes the rest at the end', () => {
    const { b } = make(10_000);
    for (let i = 0; i < 3; i++) b.write('out', 'x');
    expect(b.write('out', 'a'.repeat(150))).toEqual([{ stream: 'out', text: 'a'.repeat(150) }]);
    b.write('err', 'e');
    expect(b.flush()).toEqual([{ stream: 'err', text: 'e' }]);
    expect(b.flush()).toEqual([]);
  });
  it('keeps the stream of each chunk', () => {
    const { b } = make();
    for (let i = 0; i < 3; i++) b.write('out', 'x');
    b.write('err', 'e');
    b.write('out', 'o');
    expect(b.flush()).toEqual([{ stream: 'err', text: 'e' }, { stream: 'out', text: 'o' }]);
  });
  it('cuts at the limit and remembers it', () => {
    const { b } = make(5);
    expect(b.write('out', '123456789')).toEqual([{ stream: 'out', text: '12345' }]);
    expect(b.truncated).toBe(true);
    expect(b.write('out', 'more')).toEqual([]);
  });
  it('is not truncated when the output fits exactly', () => {
    const { b } = make(5);
    b.write('out', '12345');
    expect(b.truncated).toBe(false);
  });
});

describe('OutputLog', () => {
  it('joins neighbours of one stream and keeps the order', () => {
    const l = new OutputLog();
    l.append('out', 'a');
    l.append('out', 'b');
    l.append('err', 'c');
    l.append('out', 'd');
    expect(l.list).toEqual([{ stream: 'out', text: 'ab' }, { stream: 'err', text: 'c' }, { stream: 'out', text: 'd' }]);
    expect(l.text).toBe('abcd');
    expect(l.length).toBe(4);
  });
  it('caps the size and says so', () => {
    const l = new OutputLog(10, 100);
    l.append('out', '12345678');
    l.append('out', 'abcdef');
    expect(l.text).toBe('12345678ab');
    expect(l.truncated).toBe(true);
    l.append('out', 'more');
    expect(l.text).toBe('12345678ab');
  });
  it('caps the number of segments', () => {
    const l = new OutputLog(1000, 3);
    for (let i = 0; i < 10; i++) l.append(i % 2 ? 'err' : 'out', 'x');
    expect(l.list).toHaveLength(3);
    expect(l.truncated).toBe(true);
  });
  it('clears', () => {
    const l = new OutputLog();
    l.append('out', 'a');
    l.markTruncated();
    l.clear();
    expect([l.text, l.length, l.truncated]).toEqual(['', 0, false]);
  });
});

describe('trimTraceback', () => {
  const full = `Traceback (most recent call last):
  File "<morph-runner>", line 33, in _morph_run
    exec(compile(tree, '<main>', 'exec'), ns)
    ~~~~^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
  File "<main>", line 3, in <module>
    f()
  File "<main>", line 2, in f
    return 1 / 0
ZeroDivisionError: division by zero
`;
  it('drops the runner frame and the header that would lead to nothing', () => {
    const t = trimTraceback(full);
    expect(t).not.toContain('morph-runner');
    expect(t).not.toContain('exec(compile');
    expect(t).toContain('File "<main>", line 3, in <module>');
    expect(t).toContain('ZeroDivisionError: division by zero');
    expect(t.startsWith('Traceback (most recent call last):')).toBe(true);
  });
  it('drops Pyodide frames wherever they are', () => {
    const t = trimTraceback(`Traceback (most recent call last):
  File "<main>", line 1, in <module>
  File "/lib/python314.zip/_pyodide/_base.py", line 5, in x
    code
  File "/lib/python314.zip/pyodide/webloop.py", line 9, in y
ValueError: x`);
    expect(t).toBe('Traceback (most recent call last):\n  File "<main>", line 1, in <module>\nValueError: x');
  });
  it('leaves a syntax error as it is', () => {
    const s = `  File "<main>", line 1\n    print("a"\n         ^\nSyntaxError: '(' was never closed\n`;
    expect(trimTraceback(s)).toBe(s.trimEnd());
  });
  it('removes the header when no frame is left', () => {
    expect(trimTraceback('Traceback (most recent call last):\n  File "<morph-runner>", line 1, in f\n    x\nKeyError: 1')).toBe('KeyError: 1');
  });
  it('keeps frames from the standard library', () => {
    const t = trimTraceback('Traceback (most recent call last):\n  File "<main>", line 1, in <module>\n  File "/lib/python314.zip/json/__init__.py", line 346, in loads\nTypeError: x');
    expect(t).toContain('json/__init__.py');
  });
  it('cuts a very long traceback', () => {
    const t = trimTraceback('E: ' + 'x'.repeat(LIMITS.maxErrorChars + 50));
    expect(t.length).toBeLessThan(LIMITS.maxErrorChars + 60);
    expect(t).toContain('more characters');
  });
});

describe('missingModule and clip', () => {
  it('finds the top-level name of the missing module', () => {
    expect(missingModule("Traceback...\nModuleNotFoundError: No module named 'numpy'")).toBe('numpy');
    expect(missingModule("ModuleNotFoundError: No module named 'scipy.linalg'")).toBe('scipy');
    expect(missingModule("ModuleNotFoundError: No module named 'js' (not available in this sandbox)")).toBe('js');
    expect(missingModule('ValueError: nope')).toBeNull();
  });
  it('clips long text', () => {
    expect(clip('abc', 5)).toBe('abc');
    expect(clip('abcdefgh', 5)).toBe('abcde… (3 more characters)');
  });
});

describe('data files', () => {
  it('makes safe names', () => {
    expect(dataFileName('a.csv')).toBe('a.csv');
    expect(dataFileName('../../etc/passwd')).toBe('passwd');
    expect(dataFileName('C:\\dir\\x.txt')).toBe('x.txt');
    expect(dataFileName('..')).toBe('file');
    expect(dataFileName('.hidden')).toBe('hidden');
    expect(dataFileName('a\u0000b<c>.txt')).toBe('a_b_c_.txt');
    expect(dataFileName('')).toBe('file');
  });
  it('shortens long names and keeps the extension', () => {
    const n = dataFileName('a'.repeat(300) + '.json');
    expect(n.length).toBe(100);
    expect(n.endsWith('.json')).toBe(true);
  });
  it('makes names unique', () => {
    const taken = new Set(['a.txt', 'a-2.txt']);
    expect(dataFileName('a.txt', taken)).toBe('a-3.txt');
    expect(dataFileName('b', new Set(['b']))).toBe('b-2');
  });
  it('applies the limits', () => {
    const big = { name: 'big', size: LIMITS.maxInputFileBytes + 1 };
    const ok = { name: 'ok', size: 10 };
    expect(acceptDataFiles([], [ok, big])).toEqual({ accepted: [ok], rejected: 1, reason: 'too_big' });
    const many = Array.from({ length: LIMITS.maxInputFiles + 2 }, (_, i) => ({ name: `f${i}`, size: 1 }));
    const r = acceptDataFiles([], many);
    expect(r.accepted).toHaveLength(LIMITS.maxInputFiles);
    expect(r.reason).toBe('too_many');
    const half = LIMITS.maxInputTotalBytes / 2;
    const t = acceptDataFiles([{ name: 'x', size: half }], [{ name: 'y', size: half }, { name: 'z', size: 1 }]);
    expect(t.accepted.map((f) => f.name)).toEqual(['y']);
    expect(t.reason).toBe('total');
  });
});

describe('examples', () => {
  it('are non-empty, unique and within the limits', () => {
    expect(EXAMPLES.length).toBeGreaterThanOrEqual(10);
    expect(new Set(EXAMPLES.map((e) => e.id)).size).toBe(EXAMPLES.length);
    for (const e of EXAMPLES) {
      expect(e.title.trim(), e.id).not.toBe('');
      expect(e.code.trim().length, e.id).toBeGreaterThan(20);
      expect(e.code.length, e.id).toBeLessThan(2000);
      expect(e.code.endsWith('\n'), e.id).toBe(true);
    }
  });
  it('only import modules the core runtime has', () => {
    const allowed = new Set(['math', 'statistics', 'datetime', 'json', 're', 'os', 'dataclasses', 'itertools', 'sys']);
    for (const e of EXAMPLES) for (const m of e.code.matchAll(/^\s*(?:import|from)\s+([a-z_]+)/gm)) expect(allowed.has(m[1]), `${e.id}: ${m[1]}`).toBe(true);
  });
  it('have balanced brackets and quotes (a cheap syntax check; the engine test runs them for real)', () => {
    for (const e of EXAMPLES) {
      // One pass over strings and comments, so a "#" in a string and a quote in a comment are both handled.
      const stripped = e.code.replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|#.*$/gm, '""');
      for (const [o, c] of [['(', ')'], ['[', ']'], ['{', '}']]) expect(stripped.split(o).length, `${e.id} ${o}`).toBe(stripped.split(c).length);
    }
  });
});

describe('lockdown', () => {
  it('removes the network and storage from a scope', () => {
    const scope: Record<string, unknown> = { fetch: () => 1, XMLHttpRequest: class {}, WebSocket: class {}, importScripts: () => 1, Worker: class {}, indexedDB: {}, caches: {}, EventSource: class {}, Math, keep: 1 };
    expect(lockdownScope(scope)).toEqual([]);
    for (const k of REMOVED_GLOBALS) expect(k in scope, k).toBe(false);
    expect(scope['keep']).toBe(1);
    expect(scope['Math']).toBe(Math);
  });
  it('shadows a property that lives on a prototype', () => {
    const proto = { fetch: () => 1 };
    const scope = Object.create(proto) as Record<string, unknown>;
    expect(lockdownScope(scope)).toEqual([]);
    expect(typeof scope['fetch']).toBe('undefined');
  });
  it('deletes an own property and ignores a scope without a prototype', () => {
    const scope = {};
    Object.defineProperty(scope, 'fetch', { value: () => 1, configurable: true });
    const frozen = Object.create(null) as Record<string, unknown>;
    expect(lockdownScope(scope)).toEqual([]);
    expect('fetch' in scope).toBe(false);
    expect(lockdownScope(frozen)).toEqual([]);
  });
  it('reports a property it cannot touch', () => {
    const scope = {};
    Object.defineProperty(scope, 'fetch', { value: () => 1, configurable: false });
    expect(lockdownScope(scope)).toEqual(['fetch']);
  });
  it('removes navigator calls from the prototype too', () => {
    const proto = { sendBeacon: () => 1, storage: {}, userAgent: 'x' };
    const scope = { navigator: Object.create(proto) };
    lockdownScope(scope);
    expect('sendBeacon' in proto).toBe(false);
    expect('storage' in proto).toBe(false);
    expect(scope.navigator.userAgent).toBe('x');
  });
  it('gives the js module only a frozen small object', () => {
    const g = safeGlobals({ fetch: () => 1, XMLHttpRequest: 1, WebSocket: 1, postMessage: () => 1, self: {}, Math, Date, setTimeout }) as Record<string, unknown>;
    expect(Object.keys(g).sort()).toEqual(['Date', 'Math', 'setTimeout']);
    expect(Object.isFrozen(g)).toBe(true);
  });
  it('makes package loading throw', () => {
    const api = { loadPackage: () => 1, loadPackagesFromImports: () => 1 };
    blockPackageLoading(api);
    expect(() => api.loadPackage()).toThrow(/not available/);
    expect(() => api.loadPackagesFromImports()).toThrow(/not available/);
    blockPackageLoading(Object.freeze({ loadPackage: () => 1 }));
  });
  it('leaves package loading configurable, so the fatal handler of the runtime can redefine it', () => {
    const api = { loadPackage: () => 1, loadPackagesFromImports: () => 1 };
    blockPackageLoading(api);
    expect(() => Object.defineProperty(api, 'loadPackagesFromImports', { value: () => 2, configurable: true, writable: true })).not.toThrow();
    expect(api.loadPackagesFromImports()).toBe(2);
  });
  it('removes the globals from every level of the prototype chain, not only from the instance', () => {
    const base = { fetch: () => 1, importScripts: () => 1, indexedDB: {}, caches: {} };
    const mid = Object.create(base) as Record<string, unknown>;
    mid['XMLHttpRequest'] = class {};
    const scope = Object.create(mid) as Record<string, unknown>;
    scope['WebSocket'] = class {};
    expect(lockdownScope(scope)).toEqual([]);
    for (const k of REMOVED_GLOBALS) {
      expect(k in scope, k).toBe(false);
      expect(k in base, `${k} on the prototype`).toBe(false);
    }
    expect(Object.prototype.hasOwnProperty.call(mid, 'XMLHttpRequest')).toBe(false);
  });
});

describe('runner script', () => {
  it('lists the blocked modules in the Python source', () => {
    for (const m of BLOCKED_MODULES) expect(RUNNER_PY).toContain(`"${m}"`);
    expect(RUNNER_PY).toContain('def run(source, max_value)');
    expect(RUNNER_PY).not.toContain('_real_import');
  });
});

describe('formatting and worker events', () => {
  it('formats sizes and seconds', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(200_000)).toBe('195 KB');
    expect(formatBytes(13_500_000)).toBe('13 MB');
    expect(formatSeconds(40)).toBe('0.04 s');
    expect(formatSeconds(1234)).toBe('1.2 s');
    expect(formatSeconds(75_000)).toBe('75 s');
    expect(formatSeconds(0, (n) => `${n} с`)).toBe('0.00 с');
    expect(formatSeconds(1234, (n) => `${n} sn`)).toBe('1.2 sn');
  });
  it('accepts well formed events and drops the rest', () => {
    expect(parseWorkerEvent({ type: 'output', stream: 'err', text: 'x' })).toEqual({ type: 'output', stream: 'err', text: 'x' });
    expect(parseWorkerEvent({ type: 'phase', phase: 'running' })).toEqual({ type: 'phase', phase: 'running' });
    for (const bad of [null, 5, 'x', {}, { type: 'output', stream: 'x', text: 'a' }, { type: 'output', stream: 'out', text: 5 }, { type: 'phase', phase: 'fly' }]) expect(parseWorkerEvent(bad)).toBeNull();
    expect((parseWorkerEvent({ type: 'output', stream: 'out', text: 'a'.repeat(LIMITS.maxOutputChars + 5) }) as { text: string }).text).toHaveLength(LIMITS.maxOutputChars);
  });
});

describe('engine failures', () => {
  it('turns anything that is not a PythonError into an engine crash, so the worker is replaced', () => {
    for (const e of [new RangeError('Maximum call stack size exceeded'), new Error('fatal_error'), 'boom', null, new WebAssembly.RuntimeError('unreachable')]) {
      const f = asEngineFailure(e);
      expect(f).toBeInstanceOf(PythonError);
      expect(f.kind).toBe('engine_crash');
      expect(f.message).toBe(ERR.crash);
    }
    const own = new PythonError('x', 'too_big');
    expect(asEngineFailure(own)).toBe(own);
    expect(ERR.crash).toBe('The Python engine stopped. The next run starts a fresh one.');
  });
});
