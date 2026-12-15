import { describe, expect, it } from 'vitest';
import { countDone, isDone, parseDone, RECIPES, STEPS, toggleDone } from './guide';
import { TOOLS } from '../../core/tools/tool-registry';

const none = { tour: false, favorite: false, theme: false, offline: false, installed: false };

describe('guide recipes', () => {
  it('have unique ids and link to tools that exist', () => {
    expect(new Set(RECIPES.map((r) => r.id)).size).toBe(RECIPES.length);
    for (const r of RECIPES) expect(TOOLS.some((t) => '/' + t.id === r.link.to && t.ready), r.id).toBe(true);
  });
});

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
