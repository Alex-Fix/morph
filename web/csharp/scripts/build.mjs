// Builds the C# engine files: publishes the two .NET hosts, caps the WebAssembly memory, and bundles the two workers
// with the .NET loader inside, so a worker needs no script or file request of its own.
// Output: csharp/out/site/, what the site serves as /csharp/ (engine.json and one folder named after its content), and
// csharp/out/dist/, the same files as the attack test wants them.
//   node csharp/scripts/build.mjs                the files that ship (needs the .NET SDK of csharp/global.json)
//   node csharp/scripts/build.mjs --if-needed    the same, but only when something changed since the last build
//   node csharp/scripts/build.mjs --gate         also the variants of the attack test (csharp/gate/gate.mjs)
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'out');
const dist = path.join(out, 'dist');
const site = path.join(out, 'site');
const stamp = path.join(out, 'site.stamp');
const gate = process.argv.includes('--gate');
const skipPublish = process.argv.includes('--skip-publish');
const packages = process.env.NUGET_PACKAGES ?? path.join(os.homedir(), '.nuget/packages');
export const MEMORY_LIMIT_MB = 512;
/** The page tells visitors "about 8 MB" (CSHARP_DOWNLOAD_BYTES in src/app/tools/csharp/csharp-assets.ts, help, README). */
const MAX_DOWNLOAD_MB = 9;

/** Everything the output depends on, as one hash. */
function inputs() {
  const web = path.resolve(root, '..');
  const hash = createHash('sha256');
  const add = (file) => {
    if (fs.statSync(file).isDirectory()) {
      for (const f of fs.readdirSync(file).sort()) if (!['bin', 'obj'].includes(f)) add(path.join(file, f));
    } else hash.update(path.relative(web, file)).update('\0').update(fs.readFileSync(file)).update('\0');
  };
  for (const f of ['bcl-roots.props', 'global.json', 'packs.json', 'NOTICE.txt', 'compiler', 'runner', 'worker', 'scripts', 'gate/js-attacks.ts']) add(path.join(root, f));
  add(path.join(web, 'src/app/core/sandbox'));
  hash.update(JSON.parse(fs.readFileSync(path.join(web, 'node_modules/esbuild/package.json'), 'utf8')).version);
  return hash.digest('hex');
}

const wanted = inputs();
if (process.argv.includes('--if-needed') && fs.existsSync(path.join(site, 'engine.json')) && fs.existsSync(stamp) && fs.readFileSync(stamp, 'utf8') === wanted) {
  console.log('C# engine: up to date.');
  process.exit(0);
}
fs.rmSync(stamp, { force: true });
try {
  if (!skipPublish) execFileSync('dotnet', ['--version'], { cwd: root, stdio: 'ignore' });
} catch {
  console.error('The C# sandbox needs exactly the .NET SDK named in web/csharp/global.json, with dotnet on the PATH. See web/csharp/README.md.');
  process.exit(1);
}

function publish(project, name, extra = []) {
  const target = path.join(out, name);
  if (skipPublish && fs.existsSync(target)) return;
  fs.rmSync(target, { recursive: true, force: true });
  fs.rmSync(path.join(root, project, 'obj/Release'), { recursive: true, force: true });
  execFileSync('dotnet', ['publish', path.join(root, project), '-c', 'Release', '-o', target, '-p:RestoreLockedMode=true', '-v', 'quiet', '-clp:ErrorsOnly', ...extra], {
    cwd: root, // for its global.json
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

/** The lock files do not cover the runtime pack (dotnet.native.wasm and its scripts), so its package is compared with packs.json. */
function verifyPacks(host) {
  const pinned = JSON.parse(fs.readFileSync(path.join(root, 'packs.json'), 'utf8'));
  const { project } = JSON.parse(fs.readFileSync(path.join(root, host, 'obj/project.assets.json'), 'utf8'));
  for (const { name, version } of Object.values(project.frameworks).flatMap((f) => f.downloadDependencies ?? [])) {
    const v = /\d+\.\d+\.\d+[-.\w]*/.exec(version)[0];
    const id = name.toLowerCase();
    const sha512 = createHash('sha512').update(fs.readFileSync(path.join(packages, id, v, `${id}.${v}.nupkg`))).digest('base64');
    if (pinned[name]?.version !== v || pinned[name].sha512 !== sha512) throw new Error(`${name} ${v} is not the package named in csharp/packs.json (its SHA-512 is ${sha512})`);
  }
}

publish('compiler', 'compiler');
publish('runner', 'runner');
if (gate) {
  publish('compiler', 'compiler-attack', ['-p:RootInterop=true']);
  publish('runner', 'runner-attack', ['-p:RootInterop=true']);
}
for (const host of ['compiler', 'runner']) verifyPacks(host);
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

/** The licence texts of the exact versions that were built. */
function notice() {
  const version = (host, id) => {
    const libraries = JSON.parse(fs.readFileSync(path.join(root, host, 'obj/project.assets.json'), 'utf8'));
    const found = Object.keys(libraries.libraries).find((k) => k.toLowerCase().startsWith(`${id}/`)) ?? Object.values(libraries.project.frameworks)[0].downloadDependencies?.find((d) => d.name.toLowerCase() === id)?.version;
    if (!found) throw new Error(`${id} not found in ${host}`);
    return /\d+\.\d+\.\d+[-.\w]*/.exec(found)[0];
  };
  const runtime = 'microsoft.netcore.app.runtime.mono.browser-wasm';
  const dotnet = version('runner', runtime);
  const text = (f) => fs.readFileSync(path.join(packages, runtime, dotnet, f), 'utf8').replace(/\r\n/g, '\n');
  return fs.readFileSync(path.join(root, 'NOTICE.txt'), 'utf8').replace('{DOTNET}', dotnet).replace('{ROSLYN}', version('compiler', 'microsoft.codeanalysis.csharp')) + text('LICENSE.TXT') + `\n${'-'.repeat(76)}\n\n` + text('THIRD-PARTY-NOTICES.TXT');
}

// The two hosts share the runtime and most libraries, so the site has each file once. The file names carry a hash.
{
  const files = new Map();
  const engine = {};
  for (const name of ['compiler', 'runner']) {
    engine[name] = JSON.parse(fs.readFileSync(path.join(dist, name, 'files.json'), 'utf8')).map(({ name: file, integrity }) => {
      const data = fs.readFileSync(path.join(dist, name, file));
      if (files.has(file) && files.get(file).integrity !== integrity) throw new Error(`two different files are called ${file}`);
      files.set(file, { name: file, size: data.length, integrity, data });
      return file;
    });
  }
  const others = { 'NOTICE.txt': Buffer.from(notice()), 'compile.worker.js': fs.readFileSync(path.join(dist, 'compile.worker.js')), 'run.worker.js': fs.readFileSync(path.join(dist, 'run.worker.js')) };
  const hash = createHash('sha256');
  hash.update('headers 2'); // see src/app/core/tool-runner/worker-revision.ts
  for (const f of [...files.keys()].sort()) hash.update(f).update(files.get(f).integrity);
  for (const f of Object.keys(others)) hash.update(f).update(others[f]);
  const version = hash.digest('hex').slice(0, 16);
  fs.rmSync(site, { recursive: true, force: true });
  fs.mkdirSync(path.join(site, version, 'files'), { recursive: true });
  for (const f of files.values()) fs.writeFileSync(path.join(site, version, 'files', f.name), f.data);
  for (const [f, data] of Object.entries(others)) fs.writeFileSync(path.join(site, version, f), data);
  fs.writeFileSync(path.join(site, 'engine.json'), JSON.stringify({ version, files: [...files.values()].map(({ data, ...f }) => f), ...engine }));
  const all = [...[...files.values()].map((f) => f.data), others['compile.worker.js'], others['run.worker.js']];
  const mb = (n) => (n / 1e6).toFixed(1);
  const size = all.reduce((n, d) => n + d.length, 0);
  const zipped = all.reduce((n, d) => n + gzipSync(d, { level: 6 }).length, 0);
  if (zipped > MAX_DOWNLOAD_MB * 1e6) throw new Error(`the download is ${mb(zipped)} MB; the page says about 8 MB`);
  // With --skip-publish the .NET hosts may be older than their sources, so this build does not count as up to date.
  if (!skipPublish) fs.writeFileSync(stamp, wanted);
  console.log(`C# engine ${version}: ${files.size} files, ${mb(size)} MB, ${mb(zipped)} MB gzipped.`);
}
