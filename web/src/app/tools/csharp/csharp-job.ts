import { DataFile, OutFile } from '../../core/sandbox/sandbox-model';

/** A compiled snippet, as the compile worker hands it over. The page only passes it on. */
export interface Program { dll: Uint8Array; pdb: Uint8Array; script: boolean }

/** `init` loads the engine without running anything. Compiling and running are two jobs, so each can have its own time limit. */
export type CSharpJob =
  | { op: 'init' }
  | { op: 'compile'; source: string }
  | { op: 'run'; program: Program; stdin: string; files: DataFile[] };

export interface RunResult {
  /** `ended`: the program did something that ends .NET itself, such as endless recursion. */
  status: 'ok' | 'error' | 'memory' | 'ended';
  /** The exception with the lines of the code it passed, or why .NET ended. */
  error?: string;
  /** The value of the last line. */
  value?: string;
  exitCode?: number;
  /** The worker dropped output beyond the limit. */
  truncated: boolean;
  files: OutFile[];
  skippedFiles: number;
}

export type CSharpResult =
  | { op: 'ready' }
  | { op: 'compiled'; program: Program }
  | { op: 'errors'; text: string }
  | { op: 'done'; result: RunResult };
