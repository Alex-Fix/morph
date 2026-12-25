/// <reference lib="webworker" />
import * as ort from 'onnxruntime-web/wasm';
import { serveTool } from '../../core/tool-runner/worker-host';
import { BgEngine, OrtLike } from './bg-engine';
import { EngineHolder } from './bg-engine-holder';
import { BgEvent, BgJob, BgResult } from './bg-job';
import { BgError, classifyRunError } from './bg-model';
import { ToolError } from '../../core/tool-runner/tool-runner';

const holder = new EngineHolder<BgEngine>();

/** Runs the model here, in a worker, on the CPU through WebAssembly. The runtime comes from /ort/<version>/ on this site; nothing else is reachable. */
function engineFor(job: BgJob): Promise<BgEngine> {
  return holder.get(job.model, async () => {
    const wasm = ort.env.wasm;
    const origin = self.location.origin;
    wasm.wasmPaths = { mjs: new URL(job.ortMjs, origin).href, wasm: new URL(job.ortWasm, origin).href };
    wasm.numThreads = 1; // threads would need the address of ORT_THREADS_MJS_URL
    wasm.proxy = false;
    return BgEngine.load(ort as unknown as OrtLike, job.modelBytes, job.model);
  });
}

serveTool<BgJob, BgResult>(async (job, _progress, emit) => {
  const post = (e: BgEvent) => emit(e);
  try {
    post({ type: 'stage', stage: 'loading' });
    const engine = await engineFor(job);
    post({ type: 'stage', stage: 'running' });
    const t0 = performance.now();
    const mask = await engine.segment(job.rgba);
    return { mask, size: job.model.size, ms: Math.round(performance.now() - t0) };
  } catch (e) {
    const failure = e instanceof BgError ? e.failure : classifyRunError(e);
    await holder.reset(); // a failed run may have left the session in a bad state: release it and load again next time
    throw new ToolError(new BgError(failure).message, failure);
  }
});
