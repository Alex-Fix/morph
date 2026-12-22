/// <reference lib="webworker" />
import type { PyodideInterface } from 'pyodide';
import { serveTool } from '../../core/tool-runner/worker-host';
import { PYODIDE_BASE, PYODIDE_FILES, PYODIDE_TOTAL_BYTES } from './python-assets';
import { asEngineFailure, PythonEngine } from './python-engine';
import { PythonJob, PythonResult } from './python-job';
import { lockdownScope } from '../../core/sandbox/scope-lockdown';
import { safeGlobals } from './python-lockdown';
import { PythonError } from './python-model';

/** Reads each runtime file once so the browser (and the service worker) has it, and reports how much is done. */
async function prefetch(base: string, progress: (fraction: number) => void): Promise<void> {
  let done = 0;
  await Promise.all(
    PYODIDE_FILES.map(async (f) => {
      const res = await fetch(base + f.name, { cache: 'force-cache' });
      if (!res.ok || !res.body) throw new PythonError('The Python runtime could not be loaded.', 'load_failed');
      const reader = res.body.getReader();
      for (;;) {
        const { done: end, value } = await reader.read();
        if (end) break;
        done += value.byteLength;
        progress(Math.min(1, done / PYODIDE_TOTAL_BYTES));
      }
    }),
  );
}

type Boot = { loadPyodide(options: object): Promise<PyodideInterface> };
let engine: Promise<PythonEngine> | undefined;

function getEngine(progress: (fraction: number) => void): Promise<PythonEngine> {
  return (engine ??= (async () => {
    const base = new URL(PYODIDE_BASE, self.location.origin).href;
    await prefetch(base, progress);
    const mod = (await import(/* @vite-ignore */ `${base}pyodide.mjs`)) as Boot;
    const py = await mod.loadPyodide({
      indexURL: base,
      // Packages are not served. A request for one goes to a folder that does not exist.
      packageBaseUrl: `${base}no-packages/`,
      // The Python `js` module sees this small object, not the worker's global scope.
      jsglobals: safeGlobals(self as unknown as Record<string, unknown>),
      stdout: () => undefined,
      stderr: () => undefined,
    });
    // Everything the runtime needs is loaded: take the network and storage away from the scope.
    lockdownScope(self);
    return new PythonEngine(py);
  })().catch((e) => {
    engine = undefined;
    throw e;
  }));
}

serveTool<PythonJob, PythonResult>(async (job, progress, emit) => {
  let eng: PythonEngine;
  try {
    if (!engine) emit({ type: 'phase', phase: 'loading' });
    eng = await getEngine(progress);
  } catch (e) {
    if (e instanceof PythonError) throw e;
    throw new PythonError('The Python runtime could not be loaded.', 'load_failed');
  }
  if (job.op === 'init') return { op: 'ready' };
  try {
    return eng.run(job, emit);
  } catch (e) {
    // Any failure that is not the code's own error (a fatal error of the runtime, a RangeError, out of memory) leaves the runtime in an unknown state: report it so the page starts a fresh worker.
    throw asEngineFailure(e);
  }
});
