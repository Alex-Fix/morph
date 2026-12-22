import { beforeAll, describe, expect, it } from 'vitest';
import type { QuickJSWASMModule } from 'quickjs-emscripten-core';
import { OutputEvent, PhaseEvent } from '../../core/sandbox/sandbox-model';
import { JsEngine } from './js-engine';
import { JsRunJob } from './js-job';
import { LIMITS, newWasmMemory, RunResult } from './js-model';

// These tests run the real QuickJS-ng build (the Node ESM entry of the same package the browser serves). Tests run from web/.
let mod: QuickJSWASMModule | null = null;
let skipReason = '';

async function loadModule(): Promise<QuickJSWASMModule> {
  const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
  const core = (await import(/* @vite-ignore */ `file://${cwd}/node_modules/quickjs-emscripten-core/dist/index.mjs`)) as typeof import('quickjs-emscripten-core');
  const variant = (await import(/* @vite-ignore */ `file://${cwd}/node_modules/@jitl/quickjs-ng-wasmfile-release-sync/dist/index.mjs`)) as { default: unknown };
  // The same capped memory as in the worker.
  return core.newQuickJSWASMModuleFromVariant(core.newVariant(variant.default as never, { wasmMemory: newWasmMemory() }));
}

beforeAll(async () => {
  try {
    mod = await loadModule();
  } catch (e) {
    skipReason = String(e);
  }
}, 60_000);

interface Ran { result: RunResult; out: string; err: string; events: (OutputEvent | PhaseEvent)[] }

/** A fake clock: sleeping moves it forward at once, so timer tests take no real time. */
function fakeClock() {
  let t = 1_000_000;
  return { now: () => t, sleep: async (ms: number) => void (t += ms), advance: (ms: number) => (t += ms) };
}

async function run(source: string, extra: Partial<Omit<JsRunJob, 'op' | 'source'>> & { engine?: JsEngine } = {}): Promise<Ran> {
  if (!mod) throw new Error(`QuickJS not available here: ${skipReason}`);
  const clock = fakeClock();
  const engine = extra.engine ?? new JsEngine(mod, clock.now, clock.sleep);
  const events: (OutputEvent | PhaseEvent)[] = [];
  const job: JsRunJob = { op: 'run', source, stdin: extra.stdin ?? '', files: extra.files ?? [], limitMs: extra.limitMs ?? 30_000 };
  const result = await engine.run(job, (e) => events.push(e));
  const text = (s: 'out' | 'err') => events.filter((e): e is OutputEvent => e.type === 'output' && e.stream === s).map((e) => e.text).join('');
  return { result, out: text('out'), err: text('err'), events };
}

/** An engine with the real clock, for limits that depend on time. */
function realEngine(): JsEngine {
  return new JsEngine(mod!);
}

describe('JsEngine (real QuickJS-ng)', () => {
  it('prints console.log and reports the phase', async () => {
    const r = await run('console.log("hello", 1 + 2)');
    expect(r.out).toBe('hello 3\n');
    expect(r.result.status).toBe('ok');
    expect(r.events[0]).toEqual({ type: 'phase', phase: 'running' });
  });

  it('keeps log and error streams apart and in order', async () => {
    const r = await run('console.log("a"); console.error("b"); console.info("c"); console.warn("d"); console.debug("e")');
    expect(r.out).toBe('a\nc\ne\n');
    expect(r.err).toBe('b\nd\n');
    const order = r.events.filter((e): e is OutputEvent => e.type === 'output').map((e) => e.text).join('');
    expect(order).toBe('a\nb\nc\nd\ne\n');
  });

  it('shows the last value, but not undefined', async () => {
    expect((await run('let x = 6; x * 7')).result.value).toBe('42');
    expect((await run('"text"')).result.value).toBe("'text'");
    expect((await run('let y = 1')).result.value).toBeUndefined();
    expect((await run('console.log(1)')).result.value).toBeUndefined();
    expect((await run('null')).result.value).toBe('null');
  });

  it('formats every kind of value inside the realm', async () => {
    const r = await run(`
class Point { constructor() { this.x = 1; this.y = 2 } }
const o = { a: 1, 'b-c': [1, 'two', [3, [4, [5]]]], d: { e: { f: { g: 1 } } } };
o.self = o;
console.log(-0, 1n, Symbol('s'), undefined, null, true, function named() {}, () => 1, class K {});
console.log(o);
console.log(new Map([['k', 1]]), new Set([1, 2]), new Point(), new Date(0), /a+/g);
console.log(new Uint8Array([1, 2]), new ArrayBuffer(4), Promise.resolve(1), new Promise(() => {}), Object.create(null));
console.log({ get g() { throw new Error('getter ran') }, set s(v) {} });
console.log('%s is %d years and %i%%', 'Ada', 36.5, 7.9);
console.log([1, , 3], new Array(150).fill(0).length, [..."x".repeat(120)].length);
`);
    const lines = r.out.split('\n');
    expect(lines[0]).toBe("-0 1n Symbol(s) undefined null true [Function: named] [Function: (anonymous)] [class K]");
    expect(r.out).toContain("'b-c': [ 1, 'two', [ 3, [Array] ] ]");
    expect(r.out).toContain('self: [Circular]');
    expect(r.out).toContain('d: { e: { f: [Object] } }');
    expect(r.out).toContain("Map(1) { 'k' => 1 } Set(2) { 1, 2 } Point { x: 1, y: 2 } 1970-01-01T00:00:00.000Z /a+/g");
    expect(r.out).toContain('Uint8Array(2) [ 1, 2 ] ArrayBuffer { byteLength: 4 } Promise { <fulfilled> } Promise { <pending> } [Object: null prototype] {}');
    expect(r.out).toContain('{ g: [Getter], s: [Setter] }');
    expect(r.out).not.toContain('getter ran');
    expect(r.out).toContain('Ada is 36.5 years and 7%');
    expect(r.out).toContain('[ 1, <empty>, 3 ] 150 120');
  });

  it('formats a Proxy and throwing traps in the realm, without a host exception', async () => {
    const r = await run(`
const p = new Proxy({}, { ownKeys() { throw new Error('trap') }, get() { throw new Error('get') } });
console.log(p);
const { proxy, revoke } = Proxy.revocable({}, {}); revoke();
console.log(proxy);
console.log('still here');
`);
    expect(r.result.status).toBe('ok');
    expect(r.out).toContain('[value that could not be shown]');
    expect(r.out).toContain('still here');
  });

  it('reports a syntax error with line and column', async () => {
    const r = await run('let a = 1;\nlet b = (;\n');
    expect(r.result.status).toBe('error');
    expect(r.result.error).toMatch(/^SyntaxError: .*\n\s+at <main>:2:\d+/);
  });

  it('reports an uncaught error with a trimmed stack and keeps earlier output', async () => {
    const r = await run('console.log("before");\nfunction g() { throw new TypeError("boom") }\ng()');
    expect(r.out).toBe('before\n');
    expect(r.result.status).toBe('error');
    expect(r.result.error).toContain('TypeError: boom');
    expect(r.result.error).toContain('at g (<main>:2:');
    expect(r.result.error).not.toContain('<morph>');
  });

  it('reports a thrown non-error value', async () => {
    const r = await run('throw "plain"');
    expect(r.result.error).toBe("Uncaught 'plain'");
  });

  it('runs top-level await as a module and says so', async () => {
    const r = await run('const v = await Promise.resolve(5);\nconsole.log("got", v);\nv * 2');
    expect(r.result.status).toBe('ok');
    expect(r.result.module).toBe(true);
    expect(r.out).toBe('got 5\n');
    expect(r.result.value).toBeUndefined();
  });

  it('fails an import without loading anything, and flags it', async () => {
    for (const code of ['import x from "lodash";\nconsole.log(x)', 'await import("/main.js")', 'import("https://example.com/x.js").catch(e => { throw e })', 'export const a = 1;\nimport "/api/stats"']) {
      const r = await run(code);
      expect(r.result.status, code).toBe('error');
      expect(r.result.importFailed, code).toBe(true);
      expect(r.result.error, code).toContain('could not load module');
    }
  });

  it('waits for a promise as the last value: its value, or its rejection as an uncaught error', async () => {
    expect((await run('Promise.resolve(41).then(x => x + 1)')).result.value).toBe('42');
    const r = await run('(async () => { throw new RangeError("late") })()');
    expect(r.result.status).toBe('error');
    expect(r.result.error).toContain('RangeError: late');
    expect((await run('Promise.resolve(undefined)')).result.value).toBeUndefined();
  });

  it('runs microtasks before timers and timers in time order', async () => {
    const r = await run(`
setTimeout(() => console.log('t20'), 20);
setTimeout(() => console.log('t0'));
setTimeout((a, b) => console.log('t10', a, b), 10, 'x', 'y');
Promise.resolve().then(() => console.log('micro'));
queueMicrotask(() => console.log('queued'));
console.log('sync');
`);
    expect(r.out).toBe('sync\nmicro\nqueued\nt0\nt10 x y\nt20\n');
  });

  it('runs setInterval until clearInterval, and clearTimeout cancels', async () => {
    const r = await run(`
let n = 0;
const id = setInterval(() => { n++; console.log('tick', n); if (n === 3) clearInterval(id) }, 0);
const t = setTimeout(() => console.log('never'), 5);
clearTimeout(t);
`);
    expect(r.out).toBe('tick 1\ntick 2\ntick 3\n');
  });

  it('caps the number of active timers', async () => {
    const r = await run('let i = 0;\ntry { for (; i < 20000; i++) setTimeout(() => {}, 1e9) } catch (e) { console.log(e.name, i, e.message) }', { limitMs: 5_000 });
    expect(r.out).toContain(`RangeError ${LIMITS.maxTimers} Too many timers`);
  });

  it('refuses a string as a timer callback', async () => {
    const r = await run('setTimeout("console.log(1)", 0)');
    expect(r.result.error).toContain('TypeError: The callback must be a function');
  });

  it('stops a forgotten setInterval at the time limit (fake clock)', async () => {
    const clock = fakeClock();
    const r = await run('setInterval(() => {}, 100)', { engine: new JsEngine(mod!, clock.now, clock.sleep), limitMs: 5_000 });
    expect(r.result.status).toBe('timeout');
  });

  it('stops an uncaught error in a timer callback', async () => {
    const r = await run('setTimeout(() => { throw new Error("in timer") }, 1);\nsetTimeout(() => console.log("after"), 50)');
    expect(r.result.status).toBe('error');
    expect(r.result.error).toContain('Error: in timer');
    expect(r.out).toBe('');
  });

  it('answers prompt() from the input lines, then null', async () => {
    const r = await run('const a = prompt("Name?");\nconst b = prompt();\nconsole.log(a + b, prompt())', { stdin: 'Ada\nLovelace\n' });
    expect(r.out).toBe('Name?\nAdaLovelace null\n');
  });

  it('lists, reads and writes files', async () => {
    const enc = new TextEncoder();
    const data = enc.encode('a,b\n1,2\n3,4\n').buffer as ArrayBuffer;
    const r = await run(`
console.log(JSON.stringify(files.list()));
console.log(files.text('in.csv').split('\\n').length);
console.log(files.bytes('in.csv')[0]);
console.log(files.write('../out/../x.txt', 'héllo'));
console.log(files.write('raw.bin', new Uint8Array([1, 2, 3]).subarray(1)));
console.log(files.write('buf.bin', new Uint16Array([1]).buffer));
try { files.text('missing.txt') } catch (e) { console.log(e.message) }
`, { files: [{ name: 'dir/in.csv', data }] });
    expect(r.result.status, r.result.error).toBe('ok');
    expect(r.out.split('\n').slice(0, 7)).toEqual(['[{"name":"in.csv","size":12}]', '4', '97', 'x.txt', 'raw.bin', 'buf.bin', 'No file named "missing.txt". Add files under "Input and files" first.']);
    const names = r.result.files.map((f) => f.name);
    expect(names).toEqual(['x.txt', 'raw.bin', 'buf.bin']);
    expect(new TextDecoder().decode(r.result.files[0].data)).toBe('héllo');
    expect([...new Uint8Array(r.result.files[1].data)]).toEqual([2, 3]);
    expect(r.result.files[2].data.byteLength).toBe(2);
  });

  it('cleans written file names and refuses files beyond the limits', async () => {
    const r = await run(`
console.log(files.write('.htaccess', 'x'), files.write('a\\u0001b.txt', 'x'), files.write('', 'x'));
try { files.write('big.bin', new Uint8Array(17 * 1024 * 1024)) } catch (e) { console.log(e.name, e.message) }
try { files.write('big.txt', 'z'.repeat(17 * 1024 * 1024)) } catch (e) { console.log(e.name, e.message) }
for (let i = 0; i < 25; i++) { try { files.write('f' + i + '.txt', 'x') } catch (e) { console.log(i, e.name, e.message); break } }
try { files.write('obj.txt', { a: 1 }) } catch (e) { console.log(e.name) }
`);
    expect(r.out).toContain('htaccess a_b.txt file');
    expect(r.out).toContain('17 RangeError At most 20 files can be saved in one run.');
    expect(r.out).toContain('RangeError A saved file can be at most 16 MB.');
    expect(r.out).toContain('TypeError');
    expect(r.result.files.length).toBe(20);
    expect(r.result.skippedFiles).toBe(3);
  });

  it('cuts the output at the limit and says so', async () => {
    const r = await run('for (let i = 0; i < 30; i++) console.log("x".repeat(100000))');
    expect(r.result.truncated).toBe(true);
    expect(r.out.length).toBe(LIMITS.maxOutputChars);
  });

  it('caps one huge string before it leaves the realm', async () => {
    const r = await run('console.log("y".repeat(2 ** 24)); console.log("after")');
    expect(r.result.truncated).toBe(true);
    expect(r.out.length).toBe(LIMITS.maxOutputChars);
  });

  it('batches the output of a loop of 20,000 lines into few events', async () => {
    const r = await run('for (let i = 0; i < 20000; i++) console.log(i)');
    expect(r.out.split('\n').length - 1).toBe(20000);
    expect(r.events.filter((e) => e.type === 'output').length).toBeLessThan(2000);
  });

  it('refuses code that is too long and input that is too long', async () => {
    await expect(run('x = 1;\n'.repeat(40_000))).rejects.toThrow(/200 KB/);
    await expect(run('1', { stdin: 'a'.repeat(LIMITS.maxStdinChars + 1) })).rejects.toThrow(/100,000/);
  });

  it('interrupts an endless loop at the deadline and keeps the output', async () => {
    const t0 = Date.now();
    const r = await run('console.log("start"); while (true) {}', { engine: realEngine(), limitMs: 5_000 });
    expect(r.result.status).toBe('timeout');
    expect(r.out).toBe('start\n');
    expect(Date.now() - t0).toBeLessThan(8_000);
  }, 15_000);

  it('interrupts a catastrophic regular expression', async () => {
    const r = await run('/(a+)+$/.test("a".repeat(40) + "b")', { engine: realEngine(), limitMs: 5_000 });
    expect(r.result.status).toBe('timeout');
  }, 15_000);

  it('turns the memory limit into a clean error, keeps the wasm memory capped, and still runs after it', async () => {
    // Its own module: the wasm memory it grows is never given back, and would make the other tests ask for a restart.
    const own = await loadModule();
    const engine = new JsEngine(own);
    for (const code of ['const a = []; while (true) a.push(new Array(100000).fill(1))', 'const a = []; while (true) a.push({ x: Math.random() })']) {
      const r = await run(code, { engine, limitMs: 60_000 });
      expect(r.result.status, code).toBe('error');
      expect(r.result.memory, code).toBe(true);
      expect(r.result.error, code).toContain('out of memory');
      expect(own.getWasmMemory().buffer.byteLength, code).toBeLessThanOrEqual(LIMITS.maxWasmBytes);
    }
    const after = await run('console.log("after")', { engine });
    expect(after.out).toBe('after\n');
  }, 60_000);

  it('turns deep recursion into a clean error, not a crash', async () => {
    const r = await run('function f(n) { return f(n + 1) + 1 }\nf(0)');
    expect(r.result.status).toBe('error');
    expect(r.result.error).toContain('RangeError: Maximum call stack size exceeded');
    expect(r.result.restart).toBe(false);
  });

  it('gives each run a fresh realm', async () => {
    const engine = new JsEngine(mod!);
    await run('globalThis.secret = 1; Object.prototype.polluted = "yes"; Array.prototype.map = null; console.log = null', { engine });
    const r = await run('console.log(typeof secret, ({}).polluted, typeof [].map)', { engine });
    expect(r.out).toBe('undefined undefined function\n');
  });

  it('keeps the realm free of the worker and the network', async () => {
    const r = await run(`
console.log([typeof fetch, typeof XMLHttpRequest, typeof WebSocket, typeof importScripts, typeof postMessage, typeof close, typeof self, typeof indexedDB, typeof caches, typeof navigator, typeof location, typeof Worker, typeof require, typeof process, typeof std, typeof os].join());
console.log(eval('typeof fetch'), new Function('return typeof postMessage')(), ({}).constructor.constructor('return Object.keys(globalThis).join()')());
console.log(typeof performance.now(), Number.isInteger(performance.now()));
`);
    expect(r.out.split('\n')[0]).toBe(new Array(16).fill('undefined').join());
    expect(r.out.split('\n')[1]).toBe('undefined undefined ');
    expect(r.out.split('\n')[2]).toBe('number true');
  });

  it('keeps the host functions out of reach of the code', async () => {
    const r = await run(`
const seen = [];
for (const k of Object.getOwnPropertyNames(globalThis)) seen.push(k);
console.log(seen.filter((k) => /^(h|host|write|budget|fileWrite|timerSet)$/.test(k)).length);
try { console.log.caller } catch (e) { console.log('caller blocked') }
console.log(String(console.log).includes('[native code]') || String(console.log).length > 0);
`);
    expect(r.out.split('\n')[0]).toBe('0');
  });

  it('does not ask for a restart after ordinary runs', async () => {
    for (const code of ['1', 'throw 1', 'setTimeout(() => {}, 1)', 'await 1', 'Promise.reject(1)', 'files.write("a", "b")', 'new Promise(() => {})']) {
      expect((await run(code)).result.restart, code).toBe(false);
    }
  });

  it('runs every example without an error', async () => {
    const { EXAMPLES } = await import('./js-examples');
    for (const ex of EXAMPLES) {
      const r = await run(ex.code, { stdin: ex.stdin ?? '' });
      expect(r.result.status, `${ex.id}: ${r.result.error}`).toBe('ok');
      expect(r.out.length, ex.id).toBeGreaterThan(0);
    }
  });
});
