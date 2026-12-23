/** Starts the bundled .NET runtime from files the page hands over; the worker requests nothing itself. */
import { dotnet } from 'dotnet-host';
import type { FileSystem } from './leftovers';
import { hasWasmSimd } from '../../src/app/core/sandbox/wasm-simd';

export type EngineFiles = Record<string, ArrayBuffer>;

export interface Runtime {
  INTERNAL: object;
  Module: { HEAPU8: Uint8Array; FS: FileSystem };
  getAssemblyExports(name: string): Promise<Record<string, any>>;
  setModuleImports(name: string, functions: Record<string, (...args: any[]) => unknown>): void;
}

export interface Hooks {
  /** The runtime ended, and nobody could catch it: the exit code. */
  onEnd?: (code: unknown) => void;
  /** A line the runtime prints itself, not the program's output. */
  onLine?: (line: unknown) => void;
  /** A byte written to the standard output past Console.Out (Console.OpenStandardOutput). */
  onByte?: (byte: unknown) => void;
}

/** `hooks` may be filled in later: it is read at each call. */
export async function startRuntime(files: EngineFiles, assembly: string, hooks: Hooks = {}): Promise<{ runtime: Runtime; api: Record<string, any> }> {
  if (!hasWasmSimd()) throw new Error('no_simd');
  const runtime: Runtime = await dotnet
    .withModuleConfig({ stdout: (byte: unknown) => hooks.onByte?.(byte), onExit: (code: unknown) => hooks.onEnd?.(code), printErr: (line: unknown) => (hooks.onLine ? hooks.onLine(line) : console.error(line)) })
    .withResourceLoader((type: string, name: string) => {
      if (type === 'dotnetjs') return undefined; // bundled, never loaded
      const data = files[name];
      if (!data) return Promise.reject(new Error('missing_file'));
      return Promise.resolve(new Response(data, { headers: { 'content-type': 'application/wasm' } }));
    })
    .create();
  return { runtime, api: await runtime.getAssemblyExports(assembly) };
}
