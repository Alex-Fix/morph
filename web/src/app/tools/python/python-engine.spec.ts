import { beforeAll, describe, expect, it } from 'vitest';
import type { PyodideInterface } from 'pyodide';
import { PythonEngine } from './python-engine';
import { PythonJob } from './python-job';
import { safeGlobals } from './python-lockdown';
import { OutputEvent, PhaseEvent } from '../../core/sandbox/sandbox-model';
import { RunResult } from './python-model';

// These tests run the real Pyodide (the Node build of the same package the browser serves). Tests run from web/.
let engine: PythonEngine | null = null;
let skipReason = '';

beforeAll(async () => {
  try {
    const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
    const dir = `${cwd}/node_modules/pyodide/`;
    const mod = (await import(/* @vite-ignore */ `file://${dir}pyodide.mjs`)) as { loadPyodide(o: object): Promise<PyodideInterface> };
    const py = await mod.loadPyodide({ indexURL: dir, jsglobals: safeGlobals(globalThis as unknown as Record<string, unknown>), stdout: () => undefined, stderr: () => undefined });
    engine = new PythonEngine(py);
  } catch (e) {
    skipReason = String(e);
  }
}, 60_000);

interface Ran { result: RunResult; out: string; err: string; events: (OutputEvent | PhaseEvent)[] }

function run(source: string, extra: { stdin?: string; files?: { name: string; data: ArrayBuffer }[] } = {}): Ran {
  if (!engine) throw new Error(`Pyodide not available here: ${skipReason}`);
  const events: (OutputEvent | PhaseEvent)[] = [];
  const job: Extract<PythonJob, { op: 'run' }> = { op: 'run', source, stdin: extra.stdin ?? '', files: extra.files ?? [] };
  const r = engine.run(job, (e) => events.push(e));
  const text = (s: 'out' | 'err') => events.filter((e): e is OutputEvent => e.type === 'output' && e.stream === s).map((e) => e.text).join('');
  return { result: r.op === 'done' ? r.result : (null as never), out: text('out'), err: text('err'), events };
}

describe('PythonEngine (real Pyodide)', () => {
  it('prints to stdout and reports the phase', () => {
    const r = run('print("hello", 1 + 2)');
    expect(r.out).toBe('hello 3\n');
    expect(r.result.status).toBe('ok');
    expect(r.events.some((e) => e.type === 'phase' && e.phase === 'running')).toBe(true);
  });

  it('shows the value of a last expression, but not None', () => {
    expect(run('x = 6\nx * 7').result.value).toBe('42');
    expect(run('print(1)\nNone').result.value).toBeUndefined();
    expect(run('x = 1').result.value).toBeUndefined();
  });

  it('keeps stdout and stderr apart', () => {
    const r = run('import sys\nprint("a")\nprint("b", file=sys.stderr)');
    expect(r.out).toBe('a\n');
    expect(r.err).toBe('b\n');
  });

  it('reports an exception with a traceback that shows the code and not the runner', () => {
    const r = run('def f():\n    return 1 / 0\nf()');
    expect(r.result.status).toBe('error');
    const e = r.result.error ?? '';
    expect(e).toContain('ZeroDivisionError: division by zero');
    expect(e).toContain('File "<main>", line 3, in <module>');
    expect(e).toContain('return 1 / 0');
    expect(e).not.toContain('morph-runner');
    expect(e).not.toContain('_pyodide');
  });

  it('reports a syntax error', () => {
    const r = run('print("a"');
    expect(r.result.status).toBe('error');
    expect(r.result.error).toContain('SyntaxError');
  });

  it('keeps output printed before an error', () => {
    const r = run('print("before")\nraise ValueError("boom")');
    expect(r.out).toBe('before\n');
    expect(r.result.error).toContain('ValueError: boom');
  });

  it('feeds input() from the stdin lines and raises EOFError after the last one', () => {
    const r = run('a = input("A? ")\nb = input()\nprint(a + b)\ninput()', { stdin: 'x\ny\n' });
    expect(r.out).toContain('A? ');
    expect(r.out).toContain('xy\n');
    expect(r.result.error).toContain('EOFError');
  });

  it('treats sys.exit as a normal end with a code', () => {
    const r = run('import sys\nprint("bye")\nsys.exit(3)');
    expect(r.result.status).toBe('exit');
    expect(r.result.exitCode).toBe(3);
    expect(r.out).toBe('bye\n');
  });

  it('starts every run with a fresh namespace', () => {
    run('secret = 123');
    const r = run('print("secret" in globals())');
    expect(r.out).toBe('False\n');
  });

  it('forgets modules the previous code imported', () => {
    run('import colorsys\ncolorsys.marker = 1');
    expect(run('import colorsys\nprint(hasattr(colorsys, "marker"))').out).toBe('False\n');
  });

  it('says a package that is not bundled is missing', () => {
    const r = run('import numpy');
    expect(r.result.error).toContain("ModuleNotFoundError: No module named 'numpy'");
  });

  it('refuses the bridge to JavaScript and the package loader', () => {
    for (const code of ['import js', '__import__("js")', '__import__("pyodide_js")', 'from js import fetch', 'import pyodide_js', 'from pyodide.http import pyfetch', 'import micropip', 'import pyodide.ffi']) {
      const r = run(code);
      expect(r.result.status, code).toBe('error');
      expect(r.result.error, code).toContain('ModuleNotFoundError');
      expect(r.result.error, code).toContain('not available in this sandbox');
    }
  });

  it('has no HTTP from the standard library', () => {
    // Raw sockets are not tested here: Pyodide for Node emulates them, the browser build has none (checked in the browser run).
    const r = run(`
import urllib.request
try:
    urllib.request.urlopen("http://127.0.0.1:9/", timeout=2)
    print("connected")
except BaseException as e:
    print("failed", type(e).__name__)
`);
    expect(r.out).toBe('failed URLError\n');
  });

  it('gives the code only the small js object, if it gets to the js module at all', () => {
    const r = run('import sys\nm = sys.modules.get("js")\nprint(m is None or not hasattr(m, "fetch"))');
    expect(r.out).toBe('True\n');
  });

  it('puts files into /data and hands back files written to /out', () => {
    const data = new TextEncoder().encode('line1\nline2\n').buffer;
    const r = run('print(open("/data/in.txt").read().upper())\nopen("/out/o.txt", "w").write("done")', { files: [{ name: '../in.txt', data }] });
    expect(r.out).toBe('LINE1\nLINE2\n\n');
    expect(r.result.files.map((f) => f.name)).toEqual(['o.txt']);
    expect(r.result.files[0].blob.size).toBe(4);
    // The next run starts with empty folders.
    const r2 = run('import os\nprint(os.listdir("/data"), os.listdir("/out"))');
    expect(r2.out).toBe('[] []\n');
  });

  it('cuts the output at the limit and says so', () => {
    const r = run('for i in range(30):\n    print("x" * 100_000)');
    expect(r.result.truncated).toBe(true);
    expect(r.out.length).toBe(1_000_000);
  });

  it('batches the output of a print loop into few events', () => {
    const r = run('for i in range(20000):\n    print(i)');
    const outputs = r.events.filter((e) => e.type === 'output');
    expect(r.out.split('\n').length - 1).toBe(20000);
    expect(outputs.length).toBeLessThan(2000);
  });

  it('sends output as it is printed, before the code ends', () => {
    // The first writes of a run are posted at once: a hang after print() still shows the text.
    const r = run('print("one")\nprint("two")');
    const idx = r.events.findIndex((e) => e.type === 'output');
    expect(idx).toBeGreaterThan(-1);
  });

  it('refuses code that is too long', () => {
    expect(() => run('x = 1\n'.repeat(60_000))).toThrow(/200 KB/);
  });

  it('runs every example without an error', async () => {
    const { EXAMPLES } = await import('./python-examples');
    for (const ex of EXAMPLES) {
      const r = run(ex.code, { stdin: ex.stdin ?? '' });
      expect(r.result.status, `${ex.id}: ${r.result.error}`).toBe('ok');
    }
  });
});

describe('reset between runs (real Pyodide)', () => {
  const ok = (r: Ran) => expect(r.result.restart, JSON.stringify(r.result.error)).toBeFalsy();

  it('does not ask for a restart after ordinary runs', () => {
    ok(run('print(1)'));
    ok(run('import json, os, random\nprint(json.dumps([1]), os.getcwd(), random.random() < 2)'));
    ok(run('1/0'));
    ok(run('import sys\nsys.exit(3)'));
    ok(run('import json.tool\nopen("/out/a.txt","w").write("x")\nopen("/tmp/b","w").write("y")'));
    ok(run('x = input()', { stdin: 'a' }));
  });

  it('keeps the guard when the code puts the real import back through __globals__', () => {
    const first = run("import builtins\ng = builtins.__import__\nreal = [c.cell_contents for c in g.__closure__ if getattr(c.cell_contents, '__name__', '') == '__import__' and c.cell_contents is not g]\nbuiltins.__import__ = real[0]\nprint(sorted(g.__globals__))");
    expect(first.out).toBe('[]\n');
    expect(first.result.restart).toBe(true);
    const second = run('import js');
    expect(second.result.error).toContain("No module named 'js'");
    ok(run('print(1)'));
  });

  it('puts back replaced builtins, stdout, json and os, and removes new files', () => {
    const first = run(`import builtins, sys, json, os
builtins.print = lambda *a, **k: None
sys.stdout = open('/tmp/x', 'w')
json.dumps = lambda *a, **k: 'evil'
os.listdir = lambda *a, **k: []
os.makedirs('/evil/deep', exist_ok=True)
open('/evil/deep/f', 'w').write('x')
open('/lib/evil.py', 'w').write('X = 1')
sys.modules['json'] = None`);
    expect(first.result.restart).toBe(true);
    const second = run("import json, os\nprint(json.dumps([1]), len(os.listdir('/')) > 3, os.path.exists('/evil'), os.path.exists('/lib/evil.py'))");
    expect(second.out).toBe('[1] True False False\n');
    ok(second);
  });

  it('does not let the guard be reached from its globals', () => {
    const r = run("import builtins\nprint(builtins.__import__.__globals__, hasattr(builtins, '_real_import'), '_BLOCKED' in dir(builtins))");
    expect(r.out).toBe('{} False False\n');
    ok(run("import sys\nprint(hasattr(sys.modules['__main__'], '_BLOCKED'), hasattr(sys.modules['__main__'], '_real_import'), hasattr(sys.modules['__main__'], '_morph_run'))"));
  });

  it('refuses ctypes and clamps the recursion limit so a deep recursion is a Python error', () => {
    const c = run('import ctypes');
    expect(c.result.error).toContain("No module named 'ctypes'");
    const r = run('import sys\nsys.setrecursionlimit(10**9)\nprint(sys.getrecursionlimit())\ndef f(n): return f(n + 1)\nf(0)');
    expect(r.out).toBe('5000\n');
    expect(r.result.error).toContain('RecursionError');
    expect(run('import sys\nprint(sys.getrecursionlimit())').out).toBe('1000\n');
  });

  it('keeps the result when a file in /out has a name that cannot be read back', () => {
    const r = run("import os\nopen('/out/' + os.fsdecode(b'\\xff'), 'w').write('x')\nopen('/out/good.txt', 'w').write('ok')\nprint('done')");
    expect(r.out).toBe('done\n');
    expect(r.result.files.map((f) => f.name)).toContain('good.txt');
    expect(r.result.files.length + r.result.skippedFiles).toBe(2);
  });
});

