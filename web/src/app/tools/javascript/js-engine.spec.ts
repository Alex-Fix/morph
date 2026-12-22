import { beforeAll, describe, expect, it } from 'vitest';
import { OutputEvent, PhaseEvent } from '../../core/sandbox/sandbox-model';
import { asEngineFailure, JsEngine, JsEngineModules } from './js-engine';
import { JsRunJob } from './js-job';
import { LIMITS, RunResult } from './js-model';

// These tests run the real QuickJS-ng build, from the same files the browser gets. Tests run from web/.
let mod: JsEngineModules;

beforeAll(async () => {
  const name = 'node:fs';
  const fs = (await import(/* @vite-ignore */ name)) as { readFileSync(p: string): Uint8Array<ArrayBuffer> };
  const load = (f: string) => WebAssembly.compile(fs.readFileSync(`node_modules/quickjs-wasi/${f}`));
  mod = { engine: await load('quickjs.wasm'), encoding: await load('extensions/encoding/encoding.so'), structuredClone: await load('extensions/structured-clone/structured-clone.so') };
}, 60_000);

interface Ran { result: RunResult; out: string; err: string; events: (OutputEvent | PhaseEvent)[] }

/** A fake clock: sleeping moves it forward at once, so timer tests take no real time. */
function fakeClock() {
  let t = 1_000_000;
  return { now: () => t, sleep: async (ms: number) => void (t += ms), advance: (ms: number) => (t += ms) };
}

async function run(source: string, extra: Partial<Omit<JsRunJob, 'op' | 'source'>> & { engine?: JsEngine } = {}): Promise<Ran> {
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
  return new JsEngine(mod);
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

  it('reports the real syntax error of code with top-level await, export or import', async () => {
    for (const [code, line] of [
      ['const x = await f();\nlet b = (;', 2],
      ['export const a = 1;\n\nlet b = (;', 3],
      ['import x from "y";\nlet b = (;', 2],
      ['x = 010;\nlet b = (;', 2],
    ] as const) {
      const r = await run(code);
      expect(r.result.error, code).toMatch(new RegExp(`^SyntaxError: unexpected token in expression: ';'\\n\\s+at <main>:${line}:`));
      expect(r.result.importFailed, code).toBe(false);
    }
    expect((await run('function f() { await g() }')).result.error).toContain("unexpected 'await' keyword");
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

  it.each([
    ['await (new Promise((r) => setTimeout(r, 10))); console.log(1)', '1\n'],
    ['await [1]; console.log(2)', '2\n'],
    ['await (async () => console.log(3))()', '3\n'],
    ['const f = async () => { await 0; return 4 };\nconst v = [await (f())];\nconsole.log(v[0]) // end', '4\n'],
    ['await `x`; if (true) { await +1; console.log(5) }', '5\n'],
  ])('runs top-level await that also reads as a script: %s', async (code, out) => {
    const r = await run(code);
    expect(r.result.error).toBeUndefined();
    expect(r.result.status).toBe('ok');
    expect(r.result.module).toBe(true);
    expect(r.out).toBe(out);
  });

  it('keeps a script a script when await is only in async functions, in text, or a name', async () => {
    for (const [code, value] of [
      ['async function f() { await (0); return 1 }\nf()', '1'],
      ['const f = async () => { for (const x of [await (2)]) return x };\nf()', '2'],
      ['/* await (1) */ "await [1]".length', '9'],
      ['var await = 3; await + 1', '4'],
      ['function await(x) { return x }\nawait (5)', '5'],
      ['({ await: 6 }).await', '6'],
    ] as const) {
      const r = await run(code);
      expect(r.result.error, code).toBeUndefined();
      expect(r.result.module, code).toBe(false);
      expect(r.result.value, code).toBe(value);
    }
  });

  it('fails an import without loading anything, and flags it', async () => {
    for (const code of ['import x from "lodash";\nconsole.log(x)', 'await import("/main.js")', 'import("https://example.com/x.js").catch(e => { throw e })', 'export const a = 1;\nimport "/api/stats"']) {
      const r = await run(code);
      expect(r.result.status, code).toBe('error');
      expect(r.result.importFailed, code).toBe(true);
      expect((r.result.error ?? '') + r.err, code).toContain('could not load module');
    }
  });

  it('waits for a promise as the last value', async () => {
    expect((await run('Promise.resolve(41).then(x => x + 1)')).result.value).toBe('42');
    expect((await run('Promise.resolve(undefined)')).result.value).toBeUndefined();
    expect((await run('new Promise(() => {})')).result.value).toBe('Promise { <pending> }');
  });

  it('prints an unhandled promise error, goes on, and ends with an error', async () => {
    const r = await run(`
setTimeout(() => console.log('timer still runs'), 5);
(async () => { throw new RangeError('late') })();
Promise.reject('plain');
Promise.reject(new Error('second'));
console.log('sync');
`);
    expect(r.result.status).toBe('error');
    expect(r.result.error).toBeUndefined();
    expect(r.out).toBe('sync\ntimer still runs\n');
    expect(r.err).toMatch(/^Uncaught \(in promise\) RangeError: late\n\s+at .*<main>:3/);
    expect(r.err).toContain("Uncaught (in promise) 'plain'\n");
    expect(r.err).toContain('Uncaught (in promise) Error: second\n');
    expect(r.err).not.toContain('<morph>');
  });

  it('treats a promise error as handled when a handler comes before the jobs are done, and not when it comes in a timer', async () => {
    const early = await run('const p = Promise.reject(new Error("a"));\nPromise.resolve().then(() => p.catch((e) => console.log("handled", e.message)));\np.catch(() => {});');
    expect(early.result.status, early.err).toBe('ok');
    expect(early.err).toBe('');
    expect(early.out).toBe('handled a\n');
    const late = await run('const p = Promise.reject(new Error("b"));\nsetTimeout(() => p.catch((e) => console.log("late", e.message)), 5); 1');
    expect(late.result.status).toBe('error');
    expect(late.err.match(/Uncaught/g)).toHaveLength(1);
    expect(late.out).toBe('late b\n');
    const all = await run('const ps = Array.from({ length: 5000 }, (_, i) => Promise.reject(i));\nPromise.allSettled(ps).then((r) => console.log(r.length)); 0');
    expect(all.result.status).toBe('ok');
    expect(all.out).toBe('5000\n');
  });

  it('prints a limited number of promise errors', async () => {
    const r = await run('for (let i = 0; i < 500; i++) Promise.reject(i)');
    expect(r.err.match(/Uncaught/g)).toHaveLength(LIMITS.maxRejections);
    expect(r.err).toContain('… more unhandled promise errors are not shown');
  });

  it('reports the failure of a module once, as its error', async () => {
    const r = await run('await 0;\nthrow new TypeError("top")');
    expect(r.result.status).toBe('error');
    expect(r.result.error).toContain('TypeError: top');
    expect(r.err).toBe('');
  });

  it('keeps the promise errors from before a module throws', async () => {
    const r = await run('Promise.reject(new Error("first"));\nawait 0;\nPromise.reject("second");\nthrow new TypeError("top")');
    expect(r.result.error).toContain('TypeError: top');
    expect(r.err).toMatch(/^Uncaught \(in promise\) Error: first/);
    expect(r.err).toContain("Uncaught (in promise) 'second'\n");
    expect(r.err).not.toContain('top');
  });

  it('ends the run when the engine fails inside a host call, even when the code catches the error', async () => {
    const events: string[] = [];
    const job: JsRunJob = { op: 'run', source: 'try { console.log("x") } catch {}\nawait 0;\nfiles.write("a", "b")', stdin: '', files: [], limitMs: 5_000 };
    const failing = new JsEngine(mod).run(job, (e) => {
      events.push(e.type);
      if (e.type === 'output') throw new WebAssembly.RuntimeError('unreachable');
    });
    await expect(failing).rejects.toBeInstanceOf(WebAssembly.RuntimeError);
    expect(events).toEqual(['phase', 'output']);
    expect(asEngineFailure(new WebAssembly.RuntimeError('unreachable')).kind).toBe('engine_crash');
  });

  it('says when a top-level await never finished', async () => {
    const r = await run('console.log("before");\nawait new Promise(() => {});\nconsole.log("after")');
    expect(r.result.status).toBe('ok');
    expect(r.result.unfinished).toBe(true);
    expect(r.out).toBe('before\n');
    expect((await run('await 1')).result.unfinished).toBe(false);
    expect((await run('new Promise(() => {})')).result.unfinished).toBe(false);
  });

  it('keeps NUL characters and lone surrogates in output, values, input and code', async () => {
    const r = await run('const s = "a\\0b\\ud800c";\nconsole.log(s, prompt() === "x\\0y");\ns', { stdin: 'x\0y\n' });
    expect(r.out).toBe('a\0b\ud800c true\n');
    expect(r.result.value).toBe("'a\0b\ud800c'");
    expect((await run('"a\0b".length')).result.value).toBe('3');
    const f = await run('files.write("n.txt", "a\\0b"); files.text("in.txt").length', { files: [{ name: 'in.txt', data: new TextEncoder().encode('q\0r').buffer as ArrayBuffer }] });
    expect(new TextDecoder().decode(f.result.files[0].data)).toBe('a\0b');
    expect(f.result.value).toBe('3');
  });

  it('gives each call of files.bytes() its own bytes, which the code may transfer', async () => {
    const data = new Uint8Array([1, 2, 3]).buffer;
    const r = await run(`
const a = files.bytes('d.bin');
const moved = a.buffer.transfer(10);
console.log(a.length, a.buffer.detached, moved.byteLength, new Uint8Array(moved)[2]);
try { files.write('gone.bin', a.buffer) } catch (e) { console.log(e.name) }
files.write('moved.bin', moved);
files.bytes('d.bin').fill(9);
console.log(files.bytes('d.bin').join());
`, { files: [{ name: 'd.bin', data }] });
    expect(r.result.status, r.result.error).toBe('ok');
    expect(r.out.split('\n')[0]).toBe('0 true 10 3');
    expect(r.out).toContain('1,2,3\n');
    expect(r.result.files.find((f) => f.name === 'moved.bin')?.data.byteLength).toBe(10);
    expect([...new Uint8Array(data)]).toEqual([1, 2, 3]);
  });

  it('has TextEncoder, TextDecoder and structuredClone', async () => {
    const r = await run(`
const bytes = new TextEncoder().encode('héllo €');
console.log(bytes.length, new TextDecoder().decode(bytes));
const src = { when: new Date(0), list: new Map([['a', new Set([1])]]), bytes };
src.self = src;
const copy = structuredClone(src);
console.log(copy !== src, copy.self === copy, copy.when.getTime(), copy.list.get('a').has(1), copy.bytes !== bytes);
try { structuredClone(() => 1) } catch (e) { console.log(e.name) }
`);
    expect(r.out).toBe('10 héllo €\ntrue true 0 true true\nDataCloneError\n');
  });

  it('survives thrown values with hostile getters and traps', async () => {
    for (const code of [
      'throw { get message() { throw 1 }, get name() { throw 2 }, get stack() { throw 3 } }',
      'throw new Proxy({}, { get() { throw new Error("trap") }, getPrototypeOf() { throw 1 } })',
      'const e = new Error("x"); Object.defineProperty(e, "stack", { get() { throw 1 } }); Object.defineProperty(e, "message", { value: { toString() { throw 2 } } }); throw e',
      'throw null', 'throw undefined', 'throw Symbol("s")',
      'Promise.reject(new Proxy({}, { get() { throw 1 } }))',
    ]) {
      const r = await run(code);
      expect(r.result.status, code).toBe('error');
      expect((r.result.error ?? '') + r.err, code).toMatch(/Uncaught|^Error/);
    }
  });

  // The page says "ES2023 and most newer additions": each feature named here must keep working.
  it.each([
    ['array copies (ES2023)', '[3,1,2].toSorted().with(0, 9).toReversed().join()', "'3,2,9'"],
    ['findLast (ES2023)', '[1,2,3].findLast((x) => x < 3)', '2'],
    ['private methods and static blocks (ES2022)', 'class A { static n; static { A.n = 5 } #p() { return A.n } q() { return this.#p() } } new A().q()', '5'],
    ['error cause (ES2022)', 'new Error("a", { cause: 7 }).cause', '7'],
    ['regular expression flags d and v', '/[\\p{L}--[a-z]]/dv.exec("aB").indices[0].join()', "'1,2'"],
    ['lookbehind and named groups', '"$42".replace(/(?<=\\$)(?<n>\\d+)/, "[$<n>]")', "'$[42]'"],
    ['Object.groupBy (ES2024)', 'Object.keys(Object.groupBy([1,2,3], (x) => x % 2 ? "odd" : "even")).join()', "'odd,even'"],
    ['Promise.withResolvers (ES2024)', 'typeof Promise.withResolvers().resolve', "'function'"],
    ['resizable buffers and transfer (ES2024)', 'new ArrayBuffer(1, { maxByteLength: 9 }).resizable && new ArrayBuffer(2).transfer(4).byteLength', '4'],
    ['well-formed strings (ES2024)', '"a\\ud800".isWellFormed()', 'false'],
    ['iterator helpers (ES2025)', 'Iterator.from([1,2,3]).map((x) => x * 2).toArray().join()', "'2,4,6'"],
    ['set methods (ES2025)', '[...new Set([1,2]).union(new Set([3]))].join()', "'1,2,3'"],
    ['RegExp.escape (ES2025)', 'typeof RegExp.escape', "'function'"],
    ['Promise.try (ES2025)', 'Promise.try(() => 3)', '3'],
    ['Float16Array (ES2025)', 'new Float16Array([1.5])[0]', '1.5'],
    ['BigInt', '2n ** 64n', '18446744073709551616n'],
    ['WeakRef', 'const o = { a: 1 }; new WeakRef(o).deref().a', '1'],
    ['async generators', '(async () => { let s = 0; for await (const x of (async function* () { yield 1; yield 2 })()) s += x; return s })()', '3'],
  ])('supports %s', async (_name, code, value) => {
    const r = await run(code);
    expect(r.result.error, code).toBeUndefined();
    expect(r.result.value, code).toBe(value);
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
    const r = await run('setInterval(() => {}, 100)', { engine: new JsEngine(mod, clock.now, clock.sleep), limitMs: 5_000 });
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

  it('cuts the output inside a group too, and says so', async () => {
    for (const code of ['console.group("g"); console.log("y".repeat(2 ** 21))', 'console.group(); console.group(); console.log("a\\n".repeat(400000)); console.log("after")']) {
      const r = await run(code);
      expect(r.result.truncated, code).toBe(true);
      expect(r.out.length, code).toBe(LIMITS.maxOutputChars);
    }
    const fits = await run('console.group("g"); console.log("a\\nb")');
    expect(fits.out).toBe('g\n  a\n  b\n');
    expect(fits.result.truncated).toBe(false);
  });

  it('prints NaN for a value that %d, %i and %f cannot convert', async () => {
    const r = await run('console.log("%d %i %f", Symbol(), Symbol("a"), Symbol()); console.log("%d", Object.create(null)); console.log("%d %i %f", 5n, "7.5", "1.5")');
    expect(r.result.status, r.result.error).toBe('ok');
    expect(r.out).toBe('NaN NaN NaN\nNaN\n5n 7 1.5\n');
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

  it('turns the memory limit into a clean error, whatever fills it, asks for a fresh worker, and still runs after it', async () => {
    const engine = realEngine();
    for (const code of [
      'const a = []; while (true) a.push(new Array(100000).fill(1))',
      'const a = []; while (true) a.push({ x: Math.random() })',
      'const a = []; while (true) a.push("x".repeat(100000) + a.length)',
      'const a = []; while (true) a.push(new Uint8Array(1000000).fill(1))',
      'globalThis.a = []; try { while (true) a.push(new Uint8Array(10)) } catch { a = "caught" }',
      'Promise.resolve().then(() => { const a = []; while (true) a.push({ x: 1 }) })',
    ]) {
      const r = await run(code, { engine, limitMs: 60_000 });
      expect(r.result.status, code).toBe('error');
      expect(r.result.memory, code).toBe(true);
      expect(r.result.error, code).toContain('out of memory');
      expect(r.result.restart, code).toBe(true);
    }
    const after = await run('console.log("after")', { engine });
    expect(after.out).toBe('after\n');
    expect(after.result.restart).toBe(false);
  }, 60_000);

  it('does not lose memory on the calls between the code and the host', async () => {
    const r = await run('for (let i = 0; i < 300000; i++) console.log("");\nfor (let i = 0; i < 300000; i++) clearTimeout(setTimeout(() => {}, 1));', { limitMs: 60_000 });
    expect(r.result.status, r.result.error).toBe('ok');
    expect(r.result.restart).toBe(false);
  }, 30_000);

  it('turns deep recursion into a clean error, not a crash', async () => {
    const r = await run('function f(n) { return f(n + 1) + 1 }\nf(0)');
    expect(r.result.status).toBe('error');
    expect(r.result.error).toContain('RangeError: Maximum call stack size exceeded');
    expect(r.result.restart).toBe(false);
  });

  it('turns deep recursion in native code into the same error, and still runs after it', async () => {
    const engine = realEngine();
    for (const code of ['JSON.parse("[".repeat(1e6))', 'let o = {}; for (let i = 0; i < 1e5; i++) o = { o }; JSON.stringify(o)', 'const s = { toString() { return `${s}` } }; s + ""']) {
      const r = await run(`console.log("before");\n${code}`, { engine });
      expect(r.result.status, code).toBe('error');
      expect(r.result.error, code).toMatch(/^(RangeError: Maximum call stack size exceeded|SyntaxError|InternalError: stack overflow)/);
      expect(r.out, code).toBe('before\n');
      expect((await run('1 + 1', { engine })).result.value, code).toBe('2');
    }
  });

  it('gives each run a fresh realm', async () => {
    const engine = new JsEngine(mod);
    await run('globalThis.secret = 1; Object.prototype.polluted = "yes"; Array.prototype.map = null; console.log = null', { engine });
    const r = await run('console.log(typeof secret, ({}).polluted, typeof [].map)', { engine });
    expect(r.out).toBe('undefined undefined function\n');
  });

  it('keeps the realm free of the worker and the network', async () => {
    const r = await run(`
console.log([typeof fetch, typeof XMLHttpRequest, typeof WebSocket, typeof importScripts, typeof postMessage, typeof close, typeof self, typeof indexedDB, typeof caches, typeof navigator, typeof location, typeof Worker, typeof require, typeof process, typeof std, typeof os, typeof Intl, typeof URL, typeof crypto, typeof Atomics, typeof WebAssembly, typeof gc].join());
console.log(eval('typeof fetch'), new Function('return typeof postMessage')(), ({}).constructor.constructor('return Object.keys(globalThis).join()')());
console.log(typeof performance.now(), Number.isInteger(performance.now()));
`);
    expect(r.out.split('\n')[0]).toBe(new Array(22).fill('undefined').join());
    expect(r.out.split('\n')[1]).toBe('undefined undefined structuredClone');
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

  it('keeps host text out of errors the host functions cause', async () => {
    const r = await run(`
const seen = [];
for (const f of [() => files.text('nope'), () => files.write('x', 1), () => files.write('x', { length: 1 }), () => setTimeout(1)]) { try { f() } catch (e) { seen.push(e.name + e.message + e.stack) } }
console.log(seen.length, seen.join('\\n'));
`);
    expect(r.out).toContain('4 ');
    expect(r.out).not.toMatch(/node_modules|js-engine|wasm-function|file:|https?:/);
  });

  it('does not ask for a restart after ordinary runs', async () => {
    for (const code of ['1', 'throw 1', 'setTimeout(() => {}, 1)', 'await 1', 'Promise.reject(1)', 'files.write("a", "b")', 'new Promise(() => {})']) {
      expect((await run(code)).result.restart, code).toBe(false);
    }
  });

  it('ends at the deadline when promise jobs never run out', async () => {
    const r = await run('console.log("start"); function f() { Promise.resolve().then(f) } f()', { engine: realEngine(), limitMs: 5_000 });
    expect(r.result.status).toBe('timeout');
    expect(r.out).toBe('start\n');
  }, 15_000);

  it('returns cleanly when a rejected promise is left over by a thrown error or the time limit', async () => {
    const engine = new JsEngine(mod);
    expect((await run('Promise.reject(1); throw new Error("x")', { engine })).result.error).toContain('Error: x');
    expect((await run('Promise.reject(1); while (true) {}', { engine, limitMs: 5_000 })).result.status).toBe('timeout');
    expect((await run('1 + 1', { engine })).result.value).toBe('2');
  }, 15_000);

  it('runs empty code and code of exactly the size limit', async () => {
    for (const code of ['', '   \n', '// only a comment']) expect((await run(code)).result).toMatchObject({ status: 'ok', value: undefined });
    const code = '1;'.padEnd(LIMITS.maxSourceBytes, ' ');
    expect((await run(code)).result.value).toBe('1');
    await expect(run(code + ' ')).rejects.toThrow(/200 KB/);
  });

  it('refuses files beyond the input limits in the worker too', async () => {
    const one = { name: 'a', data: new ArrayBuffer(1) };
    await expect(run('1', { files: Array.from({ length: LIMITS.maxInputFiles + 1 }, () => one) })).rejects.toThrow(/do not fit/);
    await expect(run('1', { files: [{ name: 'a', data: new ArrayBuffer(LIMITS.maxInputFileBytes + 1) }] })).rejects.toThrow(/do not fit/);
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
