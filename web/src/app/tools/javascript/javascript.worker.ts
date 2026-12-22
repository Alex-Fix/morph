/// <reference lib="webworker" />
import variant from '@jitl/quickjs-ng-wasmfile-release-sync';
import { newQuickJSWASMModuleFromVariant, newVariant } from 'quickjs-emscripten-core';
import { lockdownScope } from '../../core/sandbox/scope-lockdown';
import { serveTool } from '../../core/tool-runner/worker-host';
import { QUICKJS_WASM } from './js-assets';
import { asEngineFailure, JsEngine } from './js-engine';
import { JsJob, JsResult } from './js-job';
import { parseJob } from './js-protocol';
import { ERR, JsError, newWasmMemory } from './js-model';

/**
 * Worker-only globals that can load a URL, on top of the shared list (found in Chrome's worker scope after the
 * shared lockdown). The code in QuickJS cannot reach the worker at all; this is defence in depth.
 */
const EXTRA_REMOVED = ['WebSocketStream', 'FontFace', 'fonts', 'fetchLater'];

let engine: Promise<JsEngine> | undefined;

function getEngine(): Promise<JsEngine> {
  return (engine ??= (async () => {
    // The wasm comes from this site's versioned folder, never from next to the bundled loader.
    const wasmLocation = new URL(QUICKJS_WASM, self.location.origin).href;
    const mod = await newQuickJSWASMModuleFromVariant(newVariant(variant, { wasmLocation, wasmMemory: newWasmMemory() }));
    // Everything the engine needs is loaded: take the network and storage away from the worker. If something cannot
    // be removed, the engine is not used at all.
    if (lockdownScope(self, EXTRA_REMOVED).length > 0) throw new JsError(ERR.load_failed, 'load_failed');
    return new JsEngine(mod);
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
