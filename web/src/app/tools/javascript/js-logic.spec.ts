import { describe, expect, it } from 'vitest';
import { clip, isImportError, isMemoryError, isStackOverflow, moduleErrorIsReal, trimStack } from './js-errors';
import { EXAMPLES } from './js-examples';
import { ERR, FAILURE_KINDS, LIMITS } from './js-model';
import { isArrayBuffer } from '../../core/sandbox/sandbox-protocol';
import { failureKind, failureMessage, isReady, needsFreshWorker, parseJob, parseRunResult, statsError } from './js-protocol';
import { preludeSource } from './js-prelude';
import { TimerQueue } from './js-timers';

describe('trimStack', () => {
  it('drops the prelude frames and native frames after the last frame of the code', () => {
    const t = trimStack('TypeError: boom\n    at g (<main>:2:24)\n    at <anonymous> (<main>:3:1)\n    at apply (native)\n    at fire (<morph>:180:3)');
    expect(t).toBe('TypeError: boom\n    at g (<main>:2:24)\n    at <anonymous> (<main>:3:1)');
  });
  it('keeps native frames between frames of the code', () => {
    const t = trimStack('Error: x\n    at f (<main>:1:1)\n    at map (native)\n    at <eval> (<main>:2:1)');
    expect(t).toContain('at map (native)');
  });
  it('leaves a syntax error as it is', () => {
    expect(trimStack("SyntaxError: expecting ';'\n    at <main>:2:9\n")).toBe("SyntaxError: expecting ';'\n    at <main>:2:9");
  });
  it('cuts a very long error', () => {
    const t = trimStack('Error: ' + 'x'.repeat(LIMITS.maxErrorChars + 50));
    expect(t.length).toBeLessThan(LIMITS.maxErrorChars + 60);
    expect(t).toContain('more characters');
  });
});

describe('error kinds and clip', () => {
  it('recognises the memory and import errors of the engine', () => {
    expect(isMemoryError('InternalError: out of memory\n    at f (<main>:1:1)')).toBe(true);
    expect(isMemoryError('Error: out of memory')).toBe(false);
    expect(isImportError("ReferenceError: could not load module 'lodash'")).toBe(true);
    expect(isImportError('ReferenceError: x is not defined')).toBe(false);
    expect(isImportError("Error: could not load module 'mine'")).toBe(false);
    expect(isImportError("Error: x\nReferenceError: could not load module 'mine'")).toBe(false);
  });
  it('picks the syntax error that is further on', () => {
    const at = (l: number, c: number, text = 'x') => `SyntaxError: ${text}\n    at <main>:${l}:${c}`;
    expect(moduleErrorIsReal(at(1, 17), at(2, 10))).toBe(true);
    expect(moduleErrorIsReal(at(2, 10), at(1, 17))).toBe(false);
    expect(moduleErrorIsReal(at(3, 5), at(3, 9))).toBe(true);
    expect(moduleErrorIsReal(at(3, 5), at(3, 5))).toBe(false);
    expect(moduleErrorIsReal(at(1, 21), at(1, 15, "unexpected 'await' keyword"))).toBe(true);
    expect(moduleErrorIsReal('SyntaxError: x', at(1, 1))).toBe(false);
  });
  it('recognises the stack errors of the browsers, and no other failure', () => {
    expect(isStackOverflow(new RangeError('Maximum call stack size exceeded'))).toBe(true);
    expect(isStackOverflow(new RangeError('Maximum call stack size exceeded.'))).toBe(true);
    expect(isStackOverflow(new Error('too much recursion'))).toBe(true);
    expect(isStackOverflow(new RangeError('Array buffer allocation failed'))).toBe(false);
    expect(isStackOverflow(new WebAssembly.RuntimeError('unreachable'))).toBe(false);
    expect(isStackOverflow('Maximum call stack size exceeded')).toBe(false);
  });
  it('clips long text', () => {
    expect(clip('abc', 5)).toBe('abc');
    expect(clip('abcdefgh', 5)).toBe('abcde… (3 more characters)');
  });
});

describe('TimerQueue', () => {
  it('fires in time order, then in the order the timers were set', () => {
    const q = new TimerQueue(10, 4);
    q.add(1, 20, false, 0);
    q.add(2, 10, false, 0);
    q.add(3, 10, false, 0);
    expect(q.nextAt()).toBe(10);
    expect(q.takeDue(9)).toBeNull();
    expect([q.takeDue(10), q.takeDue(10), q.takeDue(10)]).toEqual([2, 3, null]);
    expect(q.takeDue(25)).toBe(1);
    expect(q.nextAt()).toBeNull();
  });
  it('reads delays like a browser: not a number, negative or too large counts as 0', () => {
    expect(TimerQueue.delay(NaN)).toBe(0);
    expect(TimerQueue.delay(-5)).toBe(0);
    expect(TimerQueue.delay(2 ** 31)).toBe(0);
    expect(TimerQueue.delay(Infinity)).toBe(0);
    expect(TimerQueue.delay(12.9)).toBe(12);
  });
  it('repeats an interval from the time it fired, at least the minimum apart', () => {
    const q = new TimerQueue(10, 4);
    q.add(1, 0, true, 100);
    expect(q.nextAt()).toBe(104);
    expect(q.takeDue(150)).toBe(1);
    expect(q.nextAt()).toBe(154);
    q.clear(1);
    expect(q.size).toBe(0);
  });
  it('refuses timers beyond the cap, and replacing an id does not count twice', () => {
    const q = new TimerQueue(2, 4);
    expect(q.add(1, 5, false, 0)).toBe(true);
    expect(q.add(2, 5, false, 0)).toBe(true);
    expect(q.add(3, 5, false, 0)).toBe(false);
    expect(q.add(2, 9, false, 0)).toBe(true);
    expect(q.size).toBe(2);
  });
});

describe('worker messages', () => {
  const ab = new ArrayBuffer(4);
  it('accept only well-formed jobs in the worker', () => {
    expect(parseJob({ op: 'init' })).toEqual({ op: 'init' });
    const ok = parseJob({ op: 'run', source: '1', stdin: '', files: [{ name: 'a', data: ab }], limitMs: 30_000, extra: 1 });
    expect(ok).toEqual({ op: 'run', source: '1', stdin: '', files: [{ name: 'a', data: ab }], limitMs: 30_000 });
    expect(parseJob({ op: 'run', source: '1', stdin: '', files: [], limitMs: 0 })).not.toBeNull();
    for (const bad of [null, 'run', { op: 'eval' }, { op: 'run', source: 1, stdin: '', files: [], limitMs: 0 }, { op: 'run', source: '', stdin: '', files: [], limitMs: 1234 }, { op: 'run', source: '', stdin: '', files: [{ name: 'a', data: 'x' }], limitMs: 0 }, { op: 'run', source: '', stdin: '', files: {}, limitMs: 0 }]) {
      expect(parseJob(bad), JSON.stringify(bad)).toBeNull();
    }
  });

  it('check a run result on the page: types, caps and files', () => {
    const big = 'e'.repeat(LIMITS.maxErrorChars * 3);
    const r = parseRunResult({
      op: 'done',
      result: {
        status: 'error', error: big, value: 'v'.repeat(LIMITS.maxValueChars * 3), module: 'yes', importFailed: true, memory: 1, truncated: true, ms: -5, restart: true, skippedFiles: 2,
        files: [{ name: '../../evil.html', data: new TextEncoder().encode('<script>').buffer }, { name: 'evil.html', data: ab }, { name: 'x', data: 'not bytes' }, { name: 5, data: ab }],
      },
    });
    expect(r).not.toBeNull();
    expect(r!.error!.length).toBeLessThanOrEqual(LIMITS.maxErrorChars + 100);
    expect(r!.value!.length).toBeLessThanOrEqual(LIMITS.maxValueChars + 100);
    expect(r!.module).toBe(false);
    expect(r!.memory).toBe(false);
    expect(r!.importFailed).toBe(true);
    expect(r!.ms).toBe(0);
    expect(r!.files.map((f) => f.name)).toEqual(['evil.html', 'evil-2.html']);
    expect(r!.files.every((f) => f.blob.type === 'application/octet-stream')).toBe(true);
    expect(r!.skippedFiles).toBe(4);
  });

  it('refuse files beyond the limits on the page', () => {
    const files = Array.from({ length: 25 }, (_, i) => ({ name: `f${i}`, data: new ArrayBuffer(1) }));
    const r = parseRunResult({ op: 'done', result: { status: 'ok', files, skippedFiles: 0 } });
    expect(r!.files.length).toBe(LIMITS.maxOutputFiles);
    expect(r!.skippedFiles).toBe(5);
  });

  it('reject results with an unknown shape', () => {
    for (const bad of [null, 1, { op: 'ready' }, { op: 'done' }, { op: 'done', result: { status: 'weird' } }]) expect(parseRunResult(bad), JSON.stringify(bad)).toBeNull();
    expect(isReady({ op: 'ready' })).toBe(true);
    expect(isReady({ op: 'done' })).toBe(false);
  });

  it('tell real ArrayBuffers from look-alikes', () => {
    expect(isArrayBuffer(new ArrayBuffer(1))).toBe(true);
    expect(isArrayBuffer(new Uint8Array(1))).toBe(false);
    expect(isArrayBuffer({ byteLength: 1, [Symbol.toStringTag]: 'ArrayBuffer' })).toBe(false);
    expect(isArrayBuffer(Object.create(ArrayBuffer.prototype))).toBe(false);
  });

  it('map failure kinds to the page\'s own texts and to the statistics list only', () => {
    expect(failureKind('engine_crash')).toBe('engine_crash');
    expect(failureKind('worker_crash')).toBe('worker_crash');
    expect(failureKind('<img src=x>')).toBe('unexpected');
    expect(failureKind(undefined)).toBe('unexpected');
    for (const k of [...FAILURE_KINDS, 'worker_crash', 'unexpected'] as const) {
      expect(failureMessage(k)).toBe(ERR[k]);
      expect(['js_error', 'timeout', 'memory_limit', 'engine_crash', 'worker_crash', 'load_failed']).toContain(statsError(k));
    }
    expect(needsFreshWorker('engine_crash')).toBe(true);
    expect(needsFreshWorker('load_failed')).toBe(true);
    expect(needsFreshWorker('source_too_big')).toBe(false);
  });
});

describe('prelude', () => {
  it('is one function expression with the limits filled in', () => {
    const src = preludeSource();
    expect(src.startsWith('(function (h) {')).toBe(true);
    expect(src.endsWith('})')).toBe(true);
    expect(src).toContain(`at most ${LIMITS.maxTimers} can be active`);
    expect(src).not.toContain('${');
  });
});

describe('examples', () => {
  it('are non-empty, unique and within the limits', () => {
    expect(EXAMPLES.length).toBeGreaterThanOrEqual(12);
    expect(new Set(EXAMPLES.map((e) => e.id)).size).toBe(EXAMPLES.length);
    for (const e of EXAMPLES) {
      expect(e.title.trim(), e.id).not.toBe('');
      expect(e.code.trim().length, e.id).toBeGreaterThan(20);
      expect(e.code.length, e.id).toBeLessThan(2000);
      expect(e.code.endsWith('\n'), e.id).toBe(true);
    }
  });
});
