/**
 * The C# engine (.NET and the Roslyn compiler as WebAssembly) is built by `npm run build:csharp` (web/csharp/). It sits
 * in a folder named after its content; engine.json says which one, and lists the files with their sizes and hashes.
 */
export const CSHARP_ROOT = '/csharp/';
export const ENGINE_URL = `${CSHARP_ROOT}engine.json`;

/** What the page tells the visitor before anything is loaded: the gzipped download, and what stays in the browser. The build fails when the download outgrows it. */
export const CSHARP_DOWNLOAD_BYTES = 8 * 1024 * 1024;
export const CSHARP_STORED_BYTES = 20 * 1024 * 1024;

export interface EngineFile { name: string; size: number; integrity: string }
export interface Engine {
  /** The folder of this version, with a slash at the end. */
  base: string;
  files: ReadonlyMap<string, EngineFile>;
  /** The names of the files each host needs. */
  compiler: readonly string[];
  runner: readonly string[];
}

const NAME = /^[\w.-]+\.wasm$/;

/** engine.json, checked: everything in it ends up in an address. Null when it is not what the build writes. */
export function parseEngine(data: unknown): Engine | null {
  const d = data as { version?: unknown; files?: unknown; compiler?: unknown; runner?: unknown } | null;
  if (!d || typeof d !== 'object' || typeof d.version !== 'string' || !/^[0-9a-f]{16}$/.test(d.version) || !Array.isArray(d.files)) return null;
  const files = new Map<string, EngineFile>();
  for (const f of d.files as Partial<EngineFile>[]) {
    if (typeof f?.name !== 'string' || !NAME.test(f.name) || typeof f.size !== 'number' || typeof f.integrity !== 'string' || !f.integrity.startsWith('sha256-')) return null;
    files.set(f.name, { name: f.name, size: f.size, integrity: f.integrity });
  }
  const names = (v: unknown): string[] | null => (Array.isArray(v) && v.length > 0 && v.every((n) => files.has(n as string)) ? (v as string[]) : null);
  const compiler = names(d.compiler);
  const runner = names(d.runner);
  return compiler && runner ? { base: `${CSHARP_ROOT}${d.version}/`, files, compiler, runner } : null;
}
