/// <reference lib="webworker" />
import { loadJq, type Jq } from 'jq-wasm';
import { serveTool } from '../../core/tool-runner/worker-host';
import { JQ_WASM_URL } from './jq-assets';
import { JqJob, JqResult, runJq } from './query';

let engine: Promise<Jq> | undefined;

serveTool<JqJob, JqResult>(async (job) => {
  engine ??= loadJq({ wasmURL: new URL(JQ_WASM_URL, self.location.origin) }).catch((e) => { engine = undefined; throw e; });
  return runJq(await engine, job);
});
