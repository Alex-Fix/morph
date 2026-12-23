import { describe, expect, it } from 'vitest';
import { SANDBOX_LIMITS as LIMITS } from './sandbox-model';
import { OutputBatcher, OutputLog, parseWorkerEvent } from './sandbox-output';

describe('OutputBatcher', () => {
  const make = (limit = 1000) => {
    let t = 0;
    const clock = { now: () => t, set: (v: number) => (t = v) };
    return { clock, b: new OutputBatcher(clock.now, limit, 3, 50, 100) };
  };
  it('posts the first writes at once, so the last line survives a hang', () => {
    const { b } = make();
    expect(b.write('out', 'a\n')).toEqual([{ stream: 'out', text: 'a\n' }]);
    expect(b.write('out', 'b\n')).toEqual([{ stream: 'out', text: 'b\n' }]);
  });
  it('collects a burst and posts it when the window is over', () => {
    const { b, clock } = make();
    for (let i = 0; i < 3; i++) b.write('out', 'x');
    expect(b.write('out', 'y')).toEqual([]);
    expect(b.write('out', 'z')).toEqual([]);
    clock.set(60);
    expect(b.write('out', '!')).toEqual([{ stream: 'out', text: 'yz!' }]);
  });
  it('posts early when much text is waiting, and flushes the rest at the end', () => {
    const { b } = make(10_000);
    for (let i = 0; i < 3; i++) b.write('out', 'x');
    expect(b.write('out', 'a'.repeat(150))).toEqual([{ stream: 'out', text: 'a'.repeat(150) }]);
    b.write('err', 'e');
    expect(b.flush()).toEqual([{ stream: 'err', text: 'e' }]);
    expect(b.flush()).toEqual([]);
  });
  it('keeps the stream of each chunk', () => {
    const { b } = make();
    for (let i = 0; i < 3; i++) b.write('out', 'x');
    b.write('err', 'e');
    b.write('out', 'o');
    expect(b.flush()).toEqual([{ stream: 'err', text: 'e' }, { stream: 'out', text: 'o' }]);
  });
  it('cuts at the limit and remembers it', () => {
    const { b } = make(5);
    expect(b.write('out', '123456789')).toEqual([{ stream: 'out', text: '12345' }]);
    expect(b.truncated).toBe(true);
    expect(b.write('out', 'more')).toEqual([]);
  });
  it('is not truncated when the output fits exactly', () => {
    const { b } = make(5);
    b.write('out', '12345');
    expect(b.truncated).toBe(false);
  });
});

describe('OutputLog', () => {
  it('joins neighbours of one stream and keeps the order', () => {
    const l = new OutputLog();
    l.append('out', 'a');
    l.append('out', 'b');
    l.append('err', 'c');
    l.append('out', 'd');
    expect(l.list).toEqual([{ stream: 'out', text: 'ab' }, { stream: 'err', text: 'c' }, { stream: 'out', text: 'd' }]);
    expect(l.text).toBe('abcd');
    expect(l.length).toBe(4);
  });
  it('caps the size and says so', () => {
    const l = new OutputLog(10, 100);
    l.append('out', '12345678');
    l.append('out', 'abcdef');
    expect(l.text).toBe('12345678ab');
    expect(l.truncated).toBe(true);
    l.append('out', 'more');
    expect(l.text).toBe('12345678ab');
  });
  it('caps the number of segments', () => {
    const l = new OutputLog(1000, 3);
    for (let i = 0; i < 10; i++) l.append(i % 2 ? 'err' : 'out', 'x');
    expect(l.list).toHaveLength(3);
    expect([l.truncated, l.tooManySegments]).toEqual([true, true]);
    l.clear();
    expect([l.truncated, l.tooManySegments]).toEqual([false, false]);
  });
  it('ends output that the worker cut at a line break, across streams', () => {
    const l = new OutputLog();
    l.append('out', 'one\ntwo\nthr');
    l.append('err', 'ee');
    l.markTruncated();
    expect([l.text, l.length, l.truncated]).toEqual(['one\ntwo\n', 8, true]);
  });
  it('keeps a cut line when it is all there is or very long', () => {
    for (const text of ['no line break', 'a\n' + 'x'.repeat(20_000)]) {
      const l = new OutputLog();
      l.append('out', text);
      l.markTruncated();
      expect([l.text, l.length]).toEqual([text, text.length]);
    }
  });
  it('clears', () => {
    const l = new OutputLog();
    l.append('out', 'a');
    l.markTruncated();
    l.clear();
    expect([l.text, l.length, l.truncated]).toEqual(['', 0, false]);
  });
});

describe('worker events', () => {
  it('accepts well formed events and drops the rest', () => {
    expect(parseWorkerEvent({ type: 'output', stream: 'err', text: 'x' })).toEqual({ type: 'output', stream: 'err', text: 'x' });
    expect(parseWorkerEvent({ type: 'phase', phase: 'running' })).toEqual({ type: 'phase', phase: 'running' });
    for (const bad of [null, 5, 'x', {}, { type: 'output', stream: 'x', text: 'a' }, { type: 'output', stream: 'out', text: 5 }, { type: 'phase', phase: 'fly' }]) expect(parseWorkerEvent(bad)).toBeNull();
    expect((parseWorkerEvent({ type: 'output', stream: 'out', text: 'a'.repeat(LIMITS.maxOutputChars + 5) }) as { text: string }).text).toHaveLength(LIMITS.maxOutputChars);
  });
});
