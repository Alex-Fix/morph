import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Follow } from './notes-follow';

describe('Follow', () => {
  let now = 10_000;
  beforeEach(() => { now = 10_000; vi.spyOn(performance, 'now').mockImplementation(() => now); });
  afterEach(() => vi.restoreAllMocks());
  const seen = () => true;
  const unseen = () => false;

  it('takes the steps of its own glide for its own, and a wheel in the middle for the person', () => {
    const f = new Follow();
    f.at(0, seen);
    f.moved(500, true);
    f.scrolled(100);
    f.scrolled(320);
    expect(f.at(1, unseen)).toBe(true);
    f.browse(); // the wheel
    f.scrolled(200);
    expect(f.at(2, unseen)).toBe(false);
  });
  it('takes a scroll after the glide arrived for one of the person', () => {
    const f = new Follow();
    f.at(0, seen);
    f.moved(500, true);
    f.scrolled(500);
    f.scrolled(480);
    expect(f.at(1, seen)).toBe(false);
    now += 3001;
    expect(f.at(2, unseen)).toBe(false);
    expect(f.at(3, seen)).toBe(true);
  });
  it('follows again when a place is chosen', () => {
    const f = new Follow();
    f.at(0, seen);
    f.scrolled(300);
    f.again();
    expect(f.at(1, unseen)).toBe(true);
  });
});
