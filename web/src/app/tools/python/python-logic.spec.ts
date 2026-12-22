import { describe, expect, it } from 'vitest';
import { EXAMPLES } from './python-examples';
import { clip, missingModule, trimTraceback } from './python-errors';
import { blockPackageLoading, safeGlobals } from './python-lockdown';
import { LIMITS } from './python-model';
import { asEngineFailure, ERR } from './python-engine';
import { PythonError } from './python-model';
import { BLOCKED_MODULES, RUNNER_PY } from './python-scripts';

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

describe('lockdown (Pyodide)', () => {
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
});

describe('runner script', () => {
  it('lists the blocked modules in the Python source', () => {
    for (const m of BLOCKED_MODULES) expect(RUNNER_PY).toContain(`"${m}"`);
    expect(RUNNER_PY).toContain('def run(source, max_value)');
    expect(RUNNER_PY).not.toContain('_real_import');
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
