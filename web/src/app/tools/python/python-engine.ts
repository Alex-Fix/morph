import type { PyodideInterface } from 'pyodide';
import { PythonJob, PythonResult } from './python-job';
import { dataFileName } from '../../core/sandbox/sandbox-files';
import { OutFile, OutputEvent, PhaseEvent, Stream, utf8Length } from '../../core/sandbox/sandbox-model';
import { OutputBatcher } from '../../core/sandbox/sandbox-output';
import { StdinFeeder } from '../../core/sandbox/stdin';
import { trimTraceback } from './python-errors';
import { LIMITS, PythonError, RunResult } from './python-model';
import { blockPackageLoading } from './python-lockdown';
import { RUNNER_PY } from './python-scripts';

export const ERR = {
  tooBig: 'This code is longer than 200 KB, which is the most the sandbox runs.',
  stdinTooBig: 'The input text is longer than 100,000 characters.',
  badFiles: 'The files do not fit the limits of the sandbox.',
  crash: 'The Python engine stopped. The next run starts a fresh one.',
} as const;

/**
 * What the worker reports for a failure of the engine itself (the code raising an error is not a failure, it is a
 * result): a fatal error of the runtime, a RangeError, running out of memory. Anything that is not already a
 * `PythonError` counts, because after such a failure the runtime is in an unknown state.
 */
export function asEngineFailure(e: unknown): PythonError {
  return e instanceof PythonError ? e : new PythonError(ERR.crash, 'engine_crash');
}

/** Sends a worker event to the page. */
export type Emit = (event: OutputEvent | PhaseEvent) => void;

/**
 * Runs code on a loaded Pyodide. Everything that touches the page (events, the clock) is handed in, so the engine
 * test can run it in Node. One engine serves many runs: each run gets a new namespace, an emptied /data, /out and
 * /tmp, and the modules the previous code imported are forgotten. State that code changes in a module that was
 * loaded at start (for example `random.seed`) stays until the runtime restarts (Stop).
 */
export class PythonEngine {
  private readonly reset: (clean: boolean) => boolean;
  private readonly runFn: (src: string, max: number) => string;
  private readonly listOut: () => string;

  constructor(private readonly py: PyodideInterface, private readonly now: () => number = () => Date.now()) {
    blockPackageLoading(py as unknown as object);
    // The runner lives in a private namespace, not in `__main__`; only these three functions leave it.
    const ns = py.runPython('{}') as unknown as { get(name: string): unknown; delete(name: string): void };
    py.runPython(RUNNER_PY, { filename: '<morph-runner>', globals: ns as never });
    const fns = ns.get('_fns') as { get(name: string): unknown };
    ns.delete('_fns');
    this.reset = fns.get('reset') as (clean: boolean) => boolean;
    this.runFn = fns.get('run') as (src: string, max: number) => string;
    this.listOut = fns.get('out_files') as () => string;
  }

  run(job: Extract<PythonJob, { op: 'run' }>, emit: Emit): PythonResult {
    const { source, stdin, files } = job;
    if (utf8Length(source) > LIMITS.maxSourceBytes) throw new PythonError(ERR.tooBig, 'source_too_big');
    if (stdin.length > LIMITS.maxStdinChars) throw new PythonError(ERR.stdinTooBig, 'stdin_too_big');
    this.checkFiles(files);

    const { py } = this;
    const started = this.now();
    const batcher = new OutputBatcher(this.now);
    const post = (chunks: { stream: Stream; text: string }[]) => {
      for (const c of chunks) emit({ type: 'output', stream: c.stream, text: c.text });
    };
    const writer = (stream: Stream) => {
      const dec = new TextDecoder();
      return {
        write: (buf: Uint8Array) => {
          post(batcher.write(stream, dec.decode(buf, { stream: true })));
          return buf.length;
        },
      };
    };
    py.setStdout(writer('out'));
    py.setStderr(writer('err'));
    const feeder = new StdinFeeder(stdin);
    py.setStdin({ stdin: () => feeder.next() });

    const { reset, runFn, listOut } = this;
    let status: RunResult['status'] = 'ok';
    let error: string | undefined;
    let value: string | undefined;
    let exitCode: number | undefined;
    const outFiles: OutFile[] = [];
    let skippedFiles = 0;
    let restart = false;
    try {
      if (reset(true)) restart = true;
      this.writeDataFiles(files);
      emit({ type: 'phase', phase: 'running' });
      const raw = JSON.parse(runFn(source, LIMITS.maxValueChars)) as [string, string];
      post(batcher.flush());
      if (raw[0] === 'error') {
        status = 'error';
        error = trimTraceback(raw[1]);
      } else if (raw[0] === 'exit') {
        status = 'exit';
        exitCode = Number(raw[1]) || 0;
      } else if (raw[0] === 'value') {
        value = raw[1];
      }
      const listed = JSON.parse(listOut()) as [string, number][];
      let total = 0;
      for (const [name, size] of listed) {
        if (outFiles.length >= LIMITS.maxOutputFiles || size > LIMITS.maxOutputFileBytes || total + size > LIMITS.maxOutputTotalBytes) {
          skippedFiles++;
          continue;
        }
        total += size;
        try {
          const bytes = py.FS.readFile(`/out/${name}`) as Uint8Array;
          outFiles.push({ name, blob: new Blob([bytes as BlobPart], { type: 'application/octet-stream' }) });
        } catch {
          // A name the file system cannot give back (for example a lone surrogate): this file is skipped, the rest is kept.
          skippedFiles++;
        }
      }
    } finally {
      post(batcher.flush());
      try {
        if (reset(false)) restart = true;
      } catch {
        restart = true;
      }
    }
    return { op: 'done', result: { status, error, value, exitCode, truncated: batcher.truncated, files: outFiles, skippedFiles, ms: Math.round(this.now() - started), restart } };
  }

  private checkFiles(files: readonly { name: string; data: ArrayBuffer }[]) {
    let total = 0;
    if (files.length > LIMITS.maxInputFiles) throw new PythonError(ERR.badFiles, 'bad_files');
    for (const f of files) {
      total += f.data.byteLength;
      if (f.data.byteLength > LIMITS.maxInputFileBytes || total > LIMITS.maxInputTotalBytes) throw new PythonError(ERR.badFiles, 'bad_files');
    }
  }

  private writeDataFiles(files: readonly { name: string; data: ArrayBuffer }[]) {
    const taken = new Set<string>();
    for (const f of files) {
      const name = dataFileName(f.name, taken);
      taken.add(name);
      this.py.FS.writeFile(`/data/${name}`, new Uint8Array(f.data));
    }
  }
}
