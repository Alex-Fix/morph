import { DataFile } from '../../core/sandbox/sandbox-model';
import { RunResult } from './python-model';

/** Work for the worker. `init` loads the runtime without running anything. */
export type PythonJob =
  | { op: 'init' }
  | { op: 'run'; source: string; stdin: string; files: DataFile[] };

export type PythonResult = { op: 'ready' } | { op: 'done'; result: RunResult };
