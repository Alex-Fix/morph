/** Starts the bundled .NET runtime from files the page hands over; the worker requests nothing itself. */
import { dotnet } from 'dotnet-host';

export type EngineFiles = Record<string, ArrayBuffer>;

export interface Runtime {
  INTERNAL: object;
  Module: { HEAPU8: Uint8Array };
  getAssemblyExports(name: string): Promise<Record<string, any>>;
}

/** A function that uses one SIMD instruction. */
const SIMD = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);

export async function startRuntime(files: EngineFiles, assembly: string): Promise<{ runtime: Runtime; api: Record<string, any> }> {
  // Without SIMD .NET's start neither succeeds nor fails, it just never ends (seen in WebKit on a processor without AVX).
  if (!WebAssembly.validate(SIMD)) throw new Error('no_simd');
  const runtime: Runtime = await dotnet
    .withResourceLoader((type: string, name: string) => {
      if (type === 'dotnetjs') return undefined; // bundled, never loaded
      const data = files[name];
      if (!data) return Promise.reject(new Error('missing_file'));
      return Promise.resolve(new Response(data, { headers: { 'content-type': 'application/wasm' } }));
    })
    .create();
  return { runtime, api: await runtime.getAssemblyExports(assembly) };
}
