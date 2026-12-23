import { describe, expect, it, vi } from 'vitest';
import { captureFragment, takeBrokenFragment, takeCapturedFragment } from './fragment';

const win = (hash: string) => {
  const replaceState = vi.fn();
  return { w: { location: { pathname: '/uk/open', search: '?a=1', hash }, history: { state: { n: 1 }, replaceState } } as unknown as Window, replaceState };
};

describe('captureFragment', () => {
  it('takes the id and removes the fragment from the address at once', () => {
    const { w, replaceState } = win('#x=abcDEF0123456789_-xyz&tool=json');
    expect(captureFragment(w)).toEqual({ id: 'abcDEF0123456789_-xyz', tool: 'json' });
    expect(replaceState).toHaveBeenCalledWith({ n: 1 }, '', '/uk/open?a=1');
    expect(takeCapturedFragment()?.id).toBe('abcDEF0123456789_-xyz');
    expect(takeCapturedFragment()).toBeNull();
  });
  it('remembers, once, that the id was broken, and removes it too', () => {
    const { w, replaceState } = win('#x=abc');
    expect(captureFragment(w)).toBeNull();
    expect(replaceState).toHaveBeenCalledWith({ n: 1 }, '', '/uk/open?a=1');
    expect(takeCapturedFragment()).toBeNull();
    expect(takeBrokenFragment()).toBe(true);
    expect(takeBrokenFragment()).toBe(false);
  });
  it('leaves an address without an id alone', () => {
    const { w, replaceState } = win('#something');
    expect(captureFragment(w)).toBeNull();
    expect(replaceState).not.toHaveBeenCalled();
  });
});
