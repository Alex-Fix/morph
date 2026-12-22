import { DataFile } from '../../core/sandbox/sandbox-model';
import { RunResult } from './js-model';

/** A run: the code, the Input box text for prompt(), the added files and the time limit in ms (0: none). */
export interface JsRunJob { op: 'run'; source: string; stdin: string; files: DataFile[]; limitMs: number }

/** Work for the worker. `init` loads the engine without running anything. */
export type JsJob = { op: 'init' } | JsRunJob;

export type JsResult = { op: 'ready' } | { op: 'done'; result: RunResult };
