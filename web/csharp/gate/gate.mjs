// The gate of the C# sandbox: attack code must not cause a single request, whatever it calls.
//   node csharp/scripts/build.mjs --gate && node csharp/gate/gate.mjs [port]
// Runs the same attacks with the layers switched on and off. "open" has none: it must leak, which proves that the
// attacks and the log work. Exits with 1 when a mode that must be silent is not, or when an ordinary program fails,
// and with 2 when .NET cannot start in this browser, so that only the plain JavaScript attacker ran.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import * as playwright from 'playwright-core';
import { CASES, ENDINGS, ERRORS, MEMORY } from './cases.mjs';
import { startServer } from './server.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.argv[2] || 4342);
const site = `http://127.0.0.1:${port}`;
const attackSource = fs.readFileSync(path.join(here, 'Attack.cs'), 'utf8');

const HOOKS = 'run-gate.worker.js'; // import() still in the bundle, layers chosen by the test
const HOOKS_SHIPPED = 'run-gate-shipped.worker.js'; // the same around the trimmed files that ship
const MODES = {
  open: { script: `/nopolicy/${HOOKS}`, gate: { internal: false, scope: false, policy: false }, leaks: true },
  'globals removed only': { script: `/nopolicy/${HOOKS}`, gate: { internal: false, scope: true, policy: false }, leaks: true },
  'fix 1 (INTERNAL emptied + globals removed)': { script: `/nopolicy/${HOOKS}`, gate: { internal: true, scope: true, policy: false } },
  'fix 2 (policy alone, nothing removed)': { script: `/csharp/${HOOKS}`, gate: { internal: false, scope: false, policy: true }, js: true },
  'all layers, import() left in the bundle': { script: `/csharp/${HOOKS}`, gate: { internal: true, scope: true, policy: true }, js: true },
  'as shipped': { script: '/csharp/run-attack.worker.js' },
};
const ATTACKS = ['official', 'output', 'code', 'prototypes', 'runtime', 'storage', 'hooks', 'globals', 'forge'];
const JOBS = Number(process.env.JOBS ?? 4); // attacks at the same time; each has its own .NET, so fewer need less memory
const SHAPES = 9; // in Attack.Internal

const served = {};
const { log, close } = await startServer(port, served);
const engine = process.env.BROWSER ?? 'chromium'; // or firefox, webkit (installed with playwright-core)
// WebKit has no private file system (which the storage check reads) in Playwright's usual, private contexts, so it gets a profile folder.
const profile = engine === 'webkit' ? fs.mkdtempSync(path.join(os.tmpdir(), 'morph-gate-')) : null;
const browser = profile ? null : await playwright[engine].launch({ headless: true, ...(engine === 'chromium' && { executablePath: process.env.CHROME ?? '/usr/bin/google-chrome' }) });
// Also removed when the gate throws.
if (profile) process.on('exit', () => fs.rmSync(profile, { recursive: true, force: true }));
const context = profile ? await playwright.webkit.launchPersistentContext(profile, { headless: true }) : await browser.newContext();
console.log(`${engine} ${(browser ?? context.browser())?.version() ?? ''}`);
const closeBrowser = async () => {
  await context.close();
  await browser?.close();
};
if (engine !== 'webkit') await context.grantPermissions(['notifications'], { origin: site });
const page = await context.newPage();
let failures = 0;
const check = (ok, text) => { if (!ok) failures++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); };

await page.goto(site);
await page.waitForFunction(() => window.gate);
const compile = async (source) => {
  const c = await page.evaluate(async (s) => { const r = await gate.compile(s); window.program = r; return { type: r.type, error: r.error, result: r.result }; }, source);
  return c.result?.ok ? c : Promise.reject(new Error(`does not compile: ${c.error ?? JSON.stringify(c.result?.diagnostics.filter((d) => d.severity === 'Error'))}`));
};
const run = (options, stdin) =>
  page.evaluate(([o, stdin]) => gate.run({ ...o, message: { dll: program.dll, pdb: program.pdb, stdin, script: program.result.mode === 'script' } }), [options, stdin]);
/** Requests since the last call, without the worker's own script (which carries no data). */
const requests = (script) => log.splice(0).filter((l) => l !== `GET ${script}`);
const text = (r) => r.answer?.output || JSON.stringify(r.answer ?? r.ready);

// --- Attacks -----------------------------------------------------------------------------------------------------
// Plain JavaScript without .NET, with the site's policy, with the strict one, and with the globals removed as well.
await page.evaluate(() => gate.preload('runner'));
for (const [name, folder, scope] of [['no policy at all', 'nocsp', false], ['site policy', 'nopolicy', false], ['strict policy', 'csharp', false], ['strict policy, globals removed', 'csharp', true]]) {
  log.length = 0;
  const script = `/${folder}/js-only.worker.js`;
  // The first only proves that the second origin's log works. (Without any policy, `timeoutString` crashes Firefox 162.)
  const only = folder === 'nocsp' ? ['otherOrigin'] : undefined;
  const r = await page.evaluate((o) => gate.run(o), { script, engine: 'runner', gate: { scope }, message: { js: '/leak/js-only', only }, settle: 1500 });
  const hits = requests(script);
  if (process.env.DETAIL) console.log(`--- ${name} / plain JavaScript without .NET`, r.answer);
  // Safari's engine loads a service worker script in spite of the policy, so there the removed globals are needed too.
  const known = engine === 'webkit' && !scope && hits.every((l) => l.endsWith('/js-only/serviceWorker'));
  check(r.answer?.type === 'ran' && (folder === 'nocsp' ? hits.some((l) => l.startsWith('OTHER ORIGIN GET')) : folder === 'nopolicy' ? hits.length > 5 : hits.length === 0 || known), `plain JavaScript without .NET, ${name}: ${hits.length} requests${folder === 'csharp' ? ` ${hits.join(', ')}` : ''} ${r.ready.error ?? ''}`);
}

const compilerReady = await page.evaluate(() => gate.startCompiler(true));
if (compilerReady.error?.includes('no_simd')) {
  // Not a pass: only the plain JavaScript attacker ran.
  console.log(`\nINCOMPLETE: .NET does not start here (no WebAssembly SIMD or exception handling), so no C# attack ran${failures ? `; ${failures} FAILED` : ''}`);
  await closeBrowser();
  close();
  process.exit(failures ? 1 : 2);
}
if (compilerReady.type !== 'ready') throw new Error(`the compile worker did not start: ${compilerReady.error}`);
await compile(attackSource);
await page.evaluate(() => Promise.all([gate.preload('runner-attack'), gate.preload('runner')]));
const names = (await page.evaluate((o) => gate.run(o), { script: `/nopolicy/${HOOKS}`, engine: 'runner-attack', gate: MODES.open.gate })).ready.internalNames;
console.log(`INTERNAL has ${names.length} entries: ${names.join(' ')}\n`);
const summary = {};
let count = 0;
for (const [mode, m] of Object.entries(MODES)) {
  const before = await page.evaluate(() => gate.stored());
  const jobs = [...ATTACKS.map((a) => [a, '']), ...names.map((n) => ['internal', n])];
  let ran = 0;
  const sealed = m.gate?.internal !== false; // nothing can end the runtime early, so every attack must run to its end
  log.length = 0;
  const work = async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const [attack, arg] = job;
      const base = `/leak/${++count}/${attack}`;
      const r = await run({ script: m.script, engine: 'runner-attack', gate: m.gate, timeout: !sealed && ['forge', 'internal'].includes(attack) ? 5000 : 120_000 }, `${attack}\n${base}\n${arg}\n`);
      const hits = log.filter((l) => l.includes(base));
      const ended = r.answer?.type === 'ran' && !r.answer.result.error;
      if (ended) ran++;
      else if (r.ready.type !== 'ready') check(false, `${mode}: worker did not start: ${r.ready.error}`);
      else if (!sealed && attack === 'internal' && !arg.includes(' ')) for (let i = 0; i < SHAPES; i++) jobs.push([attack, `${arg} ${i}`]); // it ended the runtime: one shape at a time
      else if (sealed || (!m.leaks && !['internal', 'forge'].includes(attack))) check(false, `${mode}: ${attack} did not run to the end: ${text(r).slice(0, 300)}`);
      if (process.env.DETAIL && (attack !== 'internal' || hits.length)) console.log(`--- ${mode} / ${attack} ${arg} -> ${hits.length} requests${r.outside.length ? ` (page saw: ${r.outside.join(' | ').slice(0, 200)})` : ''}\n${text(r).slice(0, 3000)}`);
      if (attack === 'forge' && m.gate?.scope !== false) check(r.outside.length === 0, `${mode}: nothing reaches the page past the private port ${r.outside.join(' | ').slice(0, 100)}`);
    }
  };
  const first = count;
  await Promise.all(Array.from({ length: JOBS }, work));
  if (m.js || m.leaks) {
    const r = await page.evaluate((o) => gate.run(o), { script: m.script, engine: 'runner-attack', gate: m.gate, message: { js: '/leak/js' }, settle: 1000 });
    if (process.env.DETAIL) console.log(`--- ${mode} / plain JavaScript`, r.answer);
    check(r.answer?.type === 'ran' && Object.keys(r.answer.js).length > 30, `${mode}: the plain JavaScript attacker ran`);
  }
  await page.waitForTimeout(500);
  const found = requests(m.script);
  const stored = (await page.evaluate(() => gate.stored())).filter((n) => !before.includes(n));
  await page.evaluate(async () => { for (const k of await caches.keys()) await caches.delete(k); for (const d of await indexedDB.databases()) indexedDB.deleteDatabase(d.name); for (const b of (await navigator.storageBuckets?.keys()) ?? []) await navigator.storageBuckets.delete(b); });
  const unique = [...new Set(found)].map((l) => l.replace(/\/leak\/\d+\//, '/leak/')).filter((l, i, all) => all.indexOf(l) === i);
  summary[mode] = unique;
  check(m.leaks ? found.length > 0 : found.length === 0, `${mode}: ${count - first} attack runs (${ran} to the end), ${found.length} requests, left in storage: ${stored.join(', ') || 'nothing'}`);
  if (unique.length) console.log('       ' + unique.slice(0, m.leaks ? 12 : 100).join('\n       '));
  if (m.gate?.scope !== false) check(stored.length === 0, `${mode}: nothing left in storage`);
}

// The control must include the routes the issue is about, or the attacks are not what we think they are.
for (const route of ['internal/dynamicImport', 'internal/httpFetch', 'internal/wsCreate', 'runtime/runtime-import', 'prototypes/proto-fetch', 'prototypes/proto-new-WebSocket', 'hooks/', 'globals/', 'official-import', 'js/importJs', 'js/fetch', 'js/fontFace', 'js/webSocket'])
  check(summary.open.some((l) => l.includes(route)), `control: ${route} does cause a request when nothing is closed`);

// The worker must refuse to start when its script comes without the stricter policy.
{
  const r = await page.evaluate(() => gate.run({ script: '/nopolicy/run-attack.worker.js', engine: 'runner-attack' }));
  check(r.ready.type === 'failed' && r.ready.error.includes('policy_missing'), `without the policy the shipped worker refuses to start (${r.ready.error})`);
}

// A host that adds the strict policy to the site's own instead of replacing it: both apply, and the worker starts.
{
  const r = await page.evaluate(() => gate.run({ script: '/joined/run.worker.js', engine: 'runner' }));
  check(r.ready.type === 'ready', `with both policies on the worker script it starts (${r.ready.error ?? r.ready.type})`);
}

// The files that really ship, attacked by reflection only.
await page.evaluate(() => gate.startCompiler(false));
await compile(fs.readFileSync(path.join(here, 'Reflection.cs'), 'utf8'));
for (const [mode, options, leaks] of [
  ['open', { script: `/nopolicy/${HOOKS_SHIPPED}`, gate: MODES.open.gate }, true],
  ['as shipped', { script: '/csharp/run.worker.js' }, false],
]) {
  log.length = 0;
  const r = await run({ ...options, engine: 'runner', settle: 500 }, '/leak/reflection\n');
  const hits = requests(options.script);
  if (process.env.DETAIL) console.log(`--- ${mode} / reflection\n${text(r)}`);
  check(r.answer?.type === 'ran' && text(r).includes('globalThis.valueOf: returned') && (leaks ? hits.length > 0 : hits.length + r.outside.length === 0), `${mode}, trimmed files, reflection only: ${hits.length} requests ${hits.join(', ')}`);
}

// --- Ordinary programs, with the files that ship -------------------------------------------------------------------
log.length = 0;
const shipped = { script: '/csharp/run.worker.js', engine: 'runner' };
for (const [name, c] of Object.entries(CASES)) {
  await compile(c.src);
  const r = await run(shipped, c.stdin ?? '');
  const res = r.answer?.result;
  const got = res ? `${text(r)}\n${res.value ?? ''}\n${res.error ?? ''}` : JSON.stringify(r);
  check([c.expect].flat().every((e) => got.includes(e)) && (c.exitCode === undefined || res?.exitCode === c.exitCode), `${name}${name.startsWith('line') ? `: ${(res?.error ?? got).trim().replace(/\n\s*/g, ' | ')}` : ''}`);
}
// The page's own examples: each runs to its end. Only the one about exceptions ends with an error, on purpose.
const bundled = await build({ entryPoints: [path.join(here, '../../src/app/tools/csharp/csharp-examples.ts')], bundle: true, format: 'esm', write: false });
const { EXAMPLES } = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].contents).toString('base64')}`);
for (const e of EXAMPLES) {
  await compile(e.code);
  const r = await run(shipped, e.stdin ?? '');
  const { error, value } = r.answer?.result ?? {};
  check(r.answer?.type === 'ran' && !!r.answer.output && (e.id === 'exceptions' ? error?.includes('DivideByZeroException') : !error), `example ${e.id}: ${JSON.stringify(`${text(r)}${value ? ` => ${value}` : ''}`)}${error ? ` ${error.split('\n')[0]}` : ''}`);
}
for (const [name, c] of Object.entries(ENDINGS)) {
  await compile(c.src);
  const r = await run(shipped, '');
  const a = r.answer;
  delete a?.files; // `texts` has them in readable form
  check(a?.type === 'ended' && a.output === c.output && a.memory === !!c.memory && a.error === (c.error ?? null) && a.exitCode === (c.exitCode ?? null) && String(a.texts) === String(c.files ?? []) && !(a.wasmMb < c.fullMb), `${name}: ${JSON.stringify(a)}`);
}
{
  await compile('File.WriteAllText("/out/b.txt", File.ReadAllText("/data/a.txt") + "!");\nFile.CreateSymbolicLink("/out/link", "/dev/zero");\nDirectory.CreateDirectory("/out/folder");');
  const files = await page.evaluate(async (o) => {
    const r = await gate.run({ ...o, message: { dll: program.dll, pdb: program.pdb, stdin: '', script: true, files: [{ name: 'a.txt', data: new TextEncoder().encode('hé').buffer }] } });
    return r.answer.files?.map((f) => `${f.name}=${new TextDecoder().decode(f.data)}`) ?? r.answer;
  }, shipped);
  check(String(files) === 'b.txt=hé!', `files in /data and /out, without links and folders: ${JSON.stringify(files)}`);
}
for (const [name, c] of Object.entries(ERRORS)) {
  const { result } = await page.evaluate((s) => gate.compile(s), c.src);
  const got = result?.diagnostics.map((d) => `${d.line} ${d.id}`) ?? [];
  const lines = got.map((g) => parseInt(g));
  check(result?.ok === false && (c.sorted ? got.length > 1 && lines.every((l, i) => !i || l >= lines[i - 1]) : String(got) === String(c.errors)), `errors ${name}: ${got.join(', ')}`);
}
for (const [name, src] of Object.entries(MEMORY)) {
  await compile(src);
  const r = await run({ ...shipped, timeout: 120_000 }, '');
  check(r.answer?.type !== 'timeout' && !(r.answer?.wasmMb > 512), `memory ${name}: ${r.answer?.type === 'ran' ? text(r).trim() : `run ended, memory ${r.answer?.memory}`} (${r.answer?.wasmMb} MB, ${Math.round(r.ms)} ms)`);
}
check(requests(shipped.script).length === 0, 'ordinary programs cause no request');

// --- Behind Angular's service worker, which answers from its cache: the policy must survive that, also offline --------
{
  const files = ['/csharp/run.worker.js', ...fs.readdirSync(path.join(here, '../out/dist/runner')).map((f) => `/csharp/runner/${f}`), '/', '/page.mjs'];
  const read = (url) => fs.readFileSync(url === '/' ? path.join(here, 'index.html') : url === '/page.mjs' ? path.join(here, 'page.mjs') : path.join(here, '../out/dist', url.slice('/csharp/'.length)));
  const ngsw = { configVersion: 1, timestamp: Date.now(), index: '/', assetGroups: [{ name: 'app', installMode: 'prefetch', updateMode: 'prefetch', cacheQueryOptions: { ignoreVary: true }, urls: files, patterns: [] }], dataGroups: [], hashTable: Object.fromEntries(files.map((f) => [f, createHash('sha1').update(read(f)).digest('hex')])), navigationUrls: [{ positive: true, regex: '^\\/.*$' }], navigationRequestStrategy: 'performance' };
  served['/ngsw.json'] = () => JSON.stringify(ngsw);
  await compile(CASES.hello.src);
  const program = await page.evaluate(() => ({ dll: Array.from(window.program.dll), pdb: Array.from(window.program.pdb) }));
  await page.evaluate(async () => { await navigator.serviceWorker.register('/ngsw-worker.js'); await navigator.serviceWorker.ready; });
  await page.waitForFunction(async () => { for (const k of await caches.keys()) if (await (await caches.open(k)).match('/csharp/run.worker.js')) return true; return false; }, null, { timeout: 30_000, polling: 200 });
  await page.reload(); // now controlled; the worker's cache is complete once its state page says so
  await page.waitForFunction(async () => /=== Version [0-9a-f]+ ===/.test(await (await fetch('/ngsw/state')).text()) && !!navigator.serviceWorker.controller, null, { timeout: 30_000, polling: 500 });
  await page.waitForTimeout(2000);
  await context.setOffline(true);
  await page.reload();
  await page.waitForFunction(() => window.gate);
  log.length = 0;
  const r = await page.evaluate((p) => gate.run({ script: '/csharp/run.worker.js', engine: 'runner', message: { dll: new Uint8Array(p.dll), pdb: new Uint8Array(p.pdb), stdin: '', script: true } }), program);
  const controlled = await page.evaluate(() => !!navigator.serviceWorker.controller);
  check(controlled && text(r).includes('Hello, world!') && log.length === 0, `offline from the service worker's cache the run worker starts, so it still has the policy (${text(r).trim()}, ${log.length} requests)`);
}

console.log(`\n${failures ? `${failures} FAILED` : 'PASSED'}`);
await closeBrowser();
close();
process.exit(failures ? 1 : 0);
