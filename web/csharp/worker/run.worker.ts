/// <reference lib="webworker" />
/** Runs one compiled program. The page starts a fresh worker for every run and ends it afterwards. */
import { DataFile, SANDBOX_LIMITS as LIMITS } from '../../src/app/core/sandbox/sandbox-model';
import { Chunk, OutputBatcher } from '../../src/app/core/sandbox/sandbox-output';
import { EngineFiles, Hooks, startRuntime } from './engine';
import { fatalReason, isOutOfMemory } from './fatal';
import { policyIsStrict, sealInternal, sealScope } from './seal';
import { jsAttacks } from '../gate/js-attacks';

interface Boot {
  files: EngineFiles;
  port: MessagePort;
  /** Attack test only: which layers to use. */
  gate?: { internal: boolean; scope: boolean; policy: boolean };
}
interface Job {
  dll: Uint8Array;
  pdb: Uint8Array;
  stdin: string;
  script: boolean;
  files?: DataFile[];
  /** Attack test only: run the plain JavaScript attacker instead. */
  js?: string;
}

/** The runtime starts with far less; it is this large only when the program needed it. The limit is 512 MB (scripts/build.mjs). */
const NEARLY_FULL = 400 * 2 ** 20;

self.onmessage = async (e: MessageEvent<Boot>) => {
  self.onmessage = null;
  const { files, port } = e.data;
  const layers = GATE && e.data.gate ? e.data.gate : { internal: true, scope: true, policy: true };
  const post = port.postMessage.bind(port);
  try {
    if (layers.policy && !(await policyIsStrict())) throw new Error('policy_missing');
    const hooks: Hooks = {};
    const { runtime, api } = await startRuntime(files, 'Morph.CSharpSandbox.Runner.dll', hooks);
    const runner = api['Runner'];
    const clock = performance.now.bind(performance);
    const batcher = new OutputBatcher(clock);
    const send = (chunks: Chunk[]) => {
      for (let i = 0; i < chunks.length; i++) post({ type: 'output', stream: chunks[i].stream, text: chunks[i].text });
    };
    // The one thing the program can call out here. It passes on text and nothing else, whatever it is called with.
    runtime.setModuleImports('morph', {
      write: (error: unknown, text: unknown) => {
        if (typeof text === 'string') send(batcher.write(error === true ? 'err' : 'out', text));
      },
    });

    let over = false;
    const said: string[] = [];
    const wasmBytes = () => runtime.Module.HEAPU8.byteLength;
    /** The runtime itself ended: memory full, Environment.Exit, or an exception nobody can catch. */
    const ended = (reason: any, memory = wasmBytes() > NEARLY_FULL) => {
      if (over) return;
      over = true;
      send(batcher.flush());
      const code = typeof reason === 'number' ? reason : reason?.name === 'ExitStatus' ? reason.status : undefined;
      const crash = fatalReason(said) ?? (typeof code === 'number' ? null : String(reason?.message ?? reason));
      post({ type: 'ended', memory, error: memory ? null : crash, exitCode: memory || crash !== null ? null : code, truncated: batcher.truncated, wasmMb: wasmBytes() / 2 ** 20 });
    };
    // After an await the program runs in callbacks of the runtime. Its end arrives here then, not at the call below. (A trap of WebAssembly itself is an error of the worker, which the page sees.)
    hooks.onEnd = (code) => ended(code);
    // The runtime says why it ends only on the console. This also keeps the program's texts out of the browser's log.
    hooks.onLine = console.warn = console.error = (line: unknown) => {
      if (typeof line !== 'string') return;
      if (said.length < 500) said.push(line);
      if (isOutOfMemory(line)) ended(undefined, true);
    };
    const internalNames = GATE ? Reflect.ownKeys(runtime.INTERNAL).map(String) : undefined;
    const attack = GATE ? jsAttacks : undefined;
    // Everything is loaded: from here on the worker has no way out except `port`, which only this file holds.
    const left = [...(layers.internal ? sealInternal(runtime.INTERNAL) : []), ...(layers.scope ? sealScope(self) : [])];
    if (left.length) throw new Error(`seal_failed: ${left.join(',')}`);
    port.onmessage = async (m: MessageEvent<Job>) => {
      const job = m.data;
      try {
        if (GATE && job.js) return post({ type: 'ran', js: await attack!(job.js) });
        runner.Prepare(job.stdin);
        for (const f of job.files ?? []) runner.PutFile(f.name, new Uint8Array(f.data));
        const result = JSON.parse(await runner.Run(job.dll, job.pdb, job.script));
        if (over) return;
        const out = takeFiles(runner);
        over = true;
        send(batcher.flush());
        post({ type: 'ran', result, ...out, truncated: batcher.truncated, wasmMb: wasmBytes() / 2 ** 20 });
      } catch (err) {
        ended(err);
      }
    };
    post({ type: 'ready', internalNames, globals: GATE ? Object.getOwnPropertyNames(self) : undefined });
  } catch (err) {
    post({ type: 'failed', error: String(err) });
  }
};

/** What the program left in /out, within the limits. */
function takeFiles(runner: any): { files: DataFile[]; skipped: number } {
  const files: DataFile[] = [];
  let skipped = 0;
  let total = 0;
  for (const [name, size] of JSON.parse(runner.ListOut()) as [string, number][]) {
    if (files.length >= LIMITS.maxOutputFiles || size > LIMITS.maxOutputFileBytes || total + size > LIMITS.maxOutputTotalBytes) {
      skipped++;
      continue;
    }
    try {
      files.push({ name, data: runner.TakeOut(name).slice().buffer });
      total += size;
    } catch {
      skipped++; // a name the file system does not give back
    }
  }
  return { files, skipped };
}
