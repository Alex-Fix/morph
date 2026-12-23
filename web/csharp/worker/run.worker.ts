/// <reference lib="webworker" />
/** Runs one compiled program. The page starts a fresh worker for every run and ends it afterwards. */
import { EngineFiles, startRuntime } from './engine';
import { policyIsStrict, sealInternal, sealScope } from './seal';
import { jsAttacks } from '../gate/js-attacks';

interface Boot {
  files: EngineFiles;
  port: MessagePort;
  /** Attack test only: which layers to use. */
  gate?: { internal: boolean; scope: boolean; policy: boolean };
}

self.onmessage = async (e: MessageEvent<Boot>) => {
  self.onmessage = null;
  const { files, port } = e.data;
  const layers = GATE && e.data.gate ? e.data.gate : { internal: true, scope: true, policy: true };
  const post = port.postMessage.bind(port);
  try {
    if (layers.policy && !(await policyIsStrict())) throw new Error('policy_missing');
    const { runtime, api } = await startRuntime(files, 'Morph.CSharpSandbox.Runner.dll');
    const run = api['Runner'].Run;
    const internalNames = GATE ? Reflect.ownKeys(runtime.INTERNAL).map(String) : undefined;
    const attack = GATE ? jsAttacks : undefined;
    // Everything is loaded: from here on the worker has no way out except `port`, which only this file holds.
    const left = [...(layers.internal ? sealInternal(runtime.INTERNAL) : []), ...(layers.scope ? sealScope(self) : [])];
    if (left.length) throw new Error(`seal_failed: ${left.join(',')}`);
    port.onmessage = async (m) => {
      try {
        if (GATE && m.data.js) return post({ type: 'ran', js: await attack!(m.data.js) });
        const json = await run(m.data.dll, m.data.pdb, m.data.stdin, m.data.script);
        post({ type: 'ran', result: JSON.parse(json), wasmMb: runtime.Module.HEAPU8.byteLength / 2 ** 20 });
      } catch (err) {
        // The runtime itself ended (memory full, Environment.Exit): what it throws then is a plain object.
        post({ type: 'failed', error: String((err as Error)?.message ?? err), wasmMb: runtime.Module.HEAPU8.byteLength / 2 ** 20 });
      }
    };
    post({ type: 'ready', internalNames, globals: GATE ? Object.getOwnPropertyNames(self) : undefined });
  } catch (err) {
    post({ type: 'failed', error: String(err) });
  }
};
