// Builds the C# engine files: publishes the two .NET hosts, caps the WebAssembly memory, and bundles the two workers
// with the .NET loader inside, so a worker needs no script or file request of its own. Output: csharp/out/dist/.
//   node csharp/scripts/build.mjs           the files that would ship
//   node csharp/scripts/build.mjs --gate    also the variants of the attack test (csharp/gate/gate.mjs)
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'out');
const dist = path.join(out, 'dist');
const gate = process.argv.includes('--gate');
const skipPublish = process.argv.includes('--skip-publish');
export const MEMORY_LIMIT_MB = 512;

function publish(project, name, extra = []) {
  const target = path.join(out, name);
  if (skipPublish && fs.existsSync(target)) return;
  fs.rmSync(target, { recursive: true, force: true });
  fs.rmSync(path.join(root, project, 'obj/Release'), { recursive: true, force: true });
  execFileSync('dotnet', ['publish', path.join(root, project), '-c', 'Release', '-o', target, '-p:RestoreLockedMode=true', '-v', 'quiet', '-clp:ErrorsOnly', ...extra], {
    stdio: 'inherit',
    env: { ...process.env, DOTNET_CLI_TELEMETRY_OPTOUT: '1', DOTNET_NOLOGO: '1' },
  });
}

/** Lowers the maximum of the memory the module defines. The engine itself enforces it, so no code in the worker can undo it. */
export function capMemory(wasm, megabytes) {
  const bytes = Buffer.from(wasm);
  let p = 8;
  const leb = () => {
    let v = 0;
    for (let shift = 0; ; shift += 7) {
      const b = bytes[p++];
      v += (b & 127) * 2 ** shift;
      if (b < 128) return v;
    }
  };
  while (p < bytes.length) {
    const id = bytes[p++];
    const size = leb();
    const end = p + size;
    if (id === 5) {
      if (leb() !== 1 || (leb() & 1) !== 1) throw new Error('expected one memory with a maximum');
      const min = leb();
      const at = p;
      leb();
      const pages = megabytes * 16;
      if (min > pages) throw new Error(`the runtime starts with ${min} pages, more than the limit`);
      for (let i = at, v = pages; i < p; i++, v = Math.floor(v / 128)) bytes[i] = (v & 127) | (i < p - 1 ? 128 : 0);
      return bytes;
    }
    p = end;
  }
  throw new Error('no memory section');
}

const IMPORT_CALL = /(?<![\w$.])import\s*\(/g;

/** Puts dotnet.js, dotnet.runtime.js and dotnet.native.js into the bundle. */
function dotnetPlugin(framework, keepImport) {
  const rel = (kind) => fs.readdirSync(framework).find((f) => new RegExp(`^dotnet\\.${kind}\\.\\w+\\.js$`).test(f));
  return {
    name: 'dotnet',
    setup(b) {
      b.onResolve({ filter: /^dotnet-host$/ }, () => ({ path: path.join(framework, 'dotnet.js') }));
      b.onLoad({ filter: /_framework[\\/]dotnet[.\w]*\.js$/ }, ({ path: file }) => {
        let code = fs.readFileSync(file, 'utf8');
        if (path.basename(file) === 'dotnet.js') {
          // The start settings are an object literal in this file; give the two module entries the bundled modules.
          for (const [key, kind] of [['jsModuleNative', 'native'], ['jsModuleRuntime', 'runtime']]) {
            const before = code;
            code = code.replace(new RegExp(`("${key}": \\[\\s*\\{\\s*"name": "[^"]+")`), `$1, "moduleExports": __${kind}`);
            if (code === before) throw new Error(`${key} not found in dotnet.js`);
            code = `import * as __${kind} from './${rel(kind)}';\n${code}`;
          }
        }
        // import() is syntax and cannot be removed at run time, so the shipped worker is built without any.
        if (!keepImport) code = code.replace(IMPORT_CALL, '__noImport(') + '\nfunction __noImport() { return Promise.reject(new Error("import is not available")); }\n';
        return { contents: code, loader: 'js' };
      });
    },
  };
}

async function bundle(entry, host, name, { keepImport = false, gateHooks = false } = {}) {
  const framework = path.join(out, host, 'wwwroot/_framework');
  const outfile = path.join(dist, name);
  await build({
    entryPoints: [path.join(root, 'worker', entry)],
    outfile,
    bundle: true,
    format: 'esm',
    target: 'es2022',
    minify: true,
    legalComments: 'none',
    logLevel: 'error',
    define: { GATE: String(gateHooks) },
    external: ['node:module', 'process', 'url', 'fs'],
    plugins: [dotnetPlugin(framework, keepImport)],
  });
  if (!keepImport && !gateHooks) {
    const code = fs.readFileSync(outfile, 'utf8');
    if (IMPORT_CALL.test(code) || /^import\b|;import\b/.test(code)) throw new Error(`${name} still contains an import`);
  }
}

/** Copies the .wasm files of a host and writes the list the page fetches. */
function copyEngine(host, name) {
  const from = path.join(out, host, 'wwwroot/_framework');
  const to = path.join(dist, name);
  fs.mkdirSync(to, { recursive: true });
  const files = fs.readdirSync(from).filter((f) => f.endsWith('.wasm'));
  const list = files.map((f) => {
    let data = fs.readFileSync(path.join(from, f));
    if (f.startsWith('dotnet.native.')) data = capMemory(data, MEMORY_LIMIT_MB);
    fs.writeFileSync(path.join(to, f), data);
    return { name: f, integrity: `sha256-${createHash('sha256').update(data).digest('base64')}` };
  });
  fs.writeFileSync(path.join(to, 'files.json'), JSON.stringify(list));
}

publish('compiler', 'compiler');
publish('runner', 'runner');
if (gate) {
  publish('compiler', 'compiler-attack', ['-p:RootInterop=true']);
  publish('runner', 'runner-attack', ['-p:RootInterop=true']);
}
fs.rmSync(dist, { recursive: true, force: true });
for (const [host, name] of [['compiler', 'compiler'], ['runner', 'runner'], ...(gate ? [['compiler-attack', 'compiler-attack'], ['runner-attack', 'runner-attack']] : [])]) copyEngine(host, name);
await bundle('compile.worker.ts', 'compiler', 'compile.worker.js');
await bundle('run.worker.ts', 'runner', 'run.worker.js');
if (gate) {
  await bundle('../gate/js-only.worker.ts', 'runner', 'js-only.worker.js', { keepImport: true });
  await bundle('compile.worker.ts', 'compiler-attack', 'compile-attack.worker.js');
  // The shipped run worker around an untrimmed interop library, and the same with switches to turn each layer off.
  await bundle('run.worker.ts', 'runner-attack', 'run-attack.worker.js');
  await bundle('run.worker.ts', 'runner-attack', 'run-gate.worker.js', { keepImport: true, gateHooks: true });
  await bundle('run.worker.ts', 'runner', 'run-gate-shipped.worker.js', { keepImport: true, gateHooks: true });
}
