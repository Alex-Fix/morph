/// <reference lib="webworker" />
/** Compiles C# with Roslyn. It never runs user code, but gets the same policy and seal as the run worker. */
import { EngineFiles, startRuntime } from './engine';
import { policyIsStrict, sealInternal, sealScope } from './seal';

const REFERENCES =
  'System.Private.CoreLib,System.Runtime,System.Console,System.Collections,System.Collections.Concurrent,System.Linq,System.Memory,System.Text.RegularExpressions,System.Runtime.Numerics,System.Text.Json,System.Threading,System.Threading.Thread,System.Threading.Tasks.Parallel,System.ObjectModel,System.Runtime.Extensions';

self.onmessage = async (e: MessageEvent<{ files: EngineFiles; port: MessagePort; interop?: boolean }>) => {
  self.onmessage = null;
  const { files, port } = e.data;
  const post = port.postMessage.bind(port);
  try {
    if (!(await policyIsStrict())) throw new Error('policy_missing');
    const { runtime, api } = await startRuntime(files, 'Morph.CSharpSandbox.Compiler.dll');
    const compiler = api['Compiler'];
    const failed = compiler.AddRuntimeReferences(REFERENCES + (e.data.interop ? ',System.Runtime.InteropServices.JavaScript' : ''));
    if (failed) throw new Error(`references: ${failed}`);
    await compiler.PrimeThreadPool();
    // The first time is slow (a second or more). Do it while the page still says "loading", as a script and as a program (`args`).
    compiler.Compile('1');
    compiler.Compile('_ = args;');
    const left = [...sealInternal(runtime.INTERNAL), ...sealScope(self)];
    if (left.length) throw new Error(`seal_failed: ${left.join(',')}`);
    port.onmessage = (m) => {
      try {
        const result = JSON.parse(compiler.Compile(m.data.source));
        post({ type: 'compiled', result, dll: result.ok ? compiler.TakeDll() : null, pdb: result.ok ? compiler.TakePdb() : null });
      } catch (err) {
        post({ type: 'failed', error: String(err) });
      }
    };
    post({ type: 'ready' });
  } catch (err) {
    post({ type: 'failed', error: String(err) });
  }
};
