/// <reference lib="webworker" />
import { lockdownScope } from '../../core/sandbox/scope-lockdown';
import { serveTool } from '../../core/tool-runner/worker-host';
import { QUICKJS_FILES } from './js-assets';
import { asEngineFailure, JsEngine } from './js-engine';
import { JsJob, JsResult } from './js-job';
import { parseJob } from './js-protocol';
import { ERR, JsError } from './js-model';

/**
 * Worker-only globals that can load a URL, on top of the shared list (found in Chrome's worker scope after the
 * shared lockdown). The code in QuickJS cannot reach the worker at all; this is defence in depth.
 */
const EXTRA_REMOVED = ['WebSocketStream', 'FontFace', 'fonts', 'fetchLater'];

/** Fetches a file of the engine from this site's versioned folder and compiles it once; each run makes its own instance. */
async function load(path: string): Promise<WebAssembly.Module> {
  const res = await fetch(new URL(path, self.location.origin).href);
  if (!res.ok) throw new Error('load_failed');
  return WebAssembly.compile(await res.arrayBuffer());
}

let engine: Promise<JsEngine> | undefined;

function getEngine(): Promise<JsEngine> {
  return (engine ??= (async () => {
    const [engine, encoding, structuredClone] = await Promise.all([load(QUICKJS_FILES.engine), load(QUICKJS_FILES.encoding), load(QUICKJS_FILES.structuredClone)]);
    // Everything the engine needs is loaded: take the network and storage away from the worker. If something cannot
    // be removed, the engine is not used at all.
    if (lockdownScope(self, EXTRA_REMOVED).length > 0) throw new JsError(ERR.load_failed, 'load_failed');
    return new JsEngine({ engine, encoding, structuredClone });
  })().catch((e) => {
    // A failed lockdown leaves the scope half-stripped: keep failing, so the page starts a fresh worker.
    if (!(e instanceof JsError)) engine = undefined;
    throw e;
  }));
}

serveTool<JsJob, JsResult>(async (input, _progress, emit) => {
  const job = parseJob(input);
  if (!job) throw new JsError(ERR.bad_job, 'bad_job');
  let eng: JsEngine;
  try {
    if (!engine) emit({ type: 'phase', phase: 'loading' });
    eng = await getEngine();
  } catch {
    throw new JsError(ERR.load_failed, 'load_failed');
  }
  if (job.op === 'init') return { op: 'ready' };
  try {
    return { op: 'done', result: await eng.run(job, emit) };
  } catch (e) {
    // A wasm trap, a host RangeError (deep native recursion) or a failed allocation leaves the module in an unknown state.
    throw asEngineFailure(e);
  }
});
