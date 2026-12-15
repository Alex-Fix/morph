/// <reference lib="webworker" />
import { loadJq, type Jq } from 'jq-wasm';
import { serveTool } from '../../core/tool-runner/worker-host';
import { JQ_WASM_URL } from './jq-assets';
import { QueryJob, QueryResult, runQuery } from './query';

let engine: Promise<Jq> | undefined;
const getEngine = () => (engine ??= loadJq({ wasmURL: new URL(JQ_WASM_URL, self.location.origin) }).catch((e) => { engine = undefined; throw e; }));

serveTool<QueryJob, QueryResult>((job, progress) => runQuery(getEngine, job, () => progress(1)));
