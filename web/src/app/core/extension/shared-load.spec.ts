import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { SHARED_LOAD, holdsSharedText } from './shared-load';

describe('holdsSharedText', () => {
  it('sees only the filled share parameters', () => {
    for (const s of ['?text=a', '?url=https%3A%2F%2Fa.b', '?title=a', '?x=1&text=a', '?text=&text=a', '?text=%20']) expect(holdsSharedText(s), s).toBe(true);
    for (const s of ['', '?text=', '?text', '?x=1', '?context=a']) expect(holdsSharedText(s), s).toBe(false);
  });
});

describe('SHARED_LOAD', () => {
  it('goes by the address at load, not by the address now', () => {
    const before = location.href;
    history.replaceState(null, '', '/open?text=later');
    try {
      expect(TestBed.inject(SHARED_LOAD)).toBe(false);
    } finally {
      history.replaceState(null, '', before);
    }
  });
});
