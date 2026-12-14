import { describe, expect, it } from 'vitest';
import { countDone, isDone, parseDone, STEPS, toggleDone } from './guide';

const none = { tour: false, favorite: false, theme: false, offline: false, installed: false };

describe('guide progress', () => {
  it('has unique step ids and a title and text for each', () => {
    expect(new Set(STEPS.map((s) => s.id)).size).toBe(STEPS.length);
    for (const s of STEPS) { expect(s.title.length).toBeGreaterThan(3); expect(s.body.length).toBeGreaterThan(20); }
  });
  it('reads stored progress defensively', () => {
    expect(parseDone(null)).toEqual([]);
    expect(parseDone('nonsense')).toEqual([]);
    expect(parseDone('{"a":1}')).toEqual([]);
    expect(parseDone('["find","find","bogus",3,"json"]')).toEqual(['find', 'json']);
  });
  it('toggles a step and ignores unknown ids', () => {
    expect(toggleDone([], 'find')).toEqual(['find']);
    expect(toggleDone(['find'], 'find')).toEqual([]);
    expect(toggleDone(['find'], 'nope')).toEqual(['find']);
  });
  it('counts ticked steps and steps Morph detects itself, once each', () => {
    expect(countDone([], none)).toBe(0);
    expect(countDone(['find'], none)).toBe(1);
    expect(countDone([], { ...none, theme: true, offline: true })).toBe(2);
    expect(countDone(['theme'], { ...none, theme: true })).toBe(1);
  });
  it('detects only the steps that have a check', () => {
    const find = STEPS.find((s) => s.id === 'find')!;
    expect(isDone(find, [], { tour: true, favorite: true, theme: true, offline: true, installed: true })).toBe(false);
    expect(isDone(STEPS.find((s) => s.id === 'favorite')!, [], { ...none, favorite: true })).toBe(true);
  });
});
