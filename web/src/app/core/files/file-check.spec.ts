import { Injector, createEnvironmentInjector, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FileCheck, OVERTAKEN } from './file-check';

describe('FileCheck', () => {
  let page: EnvironmentInjector;
  let check: FileCheck;
  const later = <T>() => {
    let ok!: (v: T) => void;
    let fail!: (e: unknown) => void;
    const work = new Promise<T>((a, b) => { ok = a; fail = b; });
    return { work: () => work, ok, fail };
  };
  beforeEach(() => {
    page = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    check = runInInjectionContext(page.get(Injector), () => new FileCheck());
  });

  it('gives the answer, and runs only until then', async () => {
    const a = later<string>();
    const release = vi.fn();
    const result = check.check(a.work, release);
    expect(check.running()).toBe(true);
    a.ok('fine');
    expect(await result).toBe('fine');
    expect(check.running()).toBe(false);
    expect(release).not.toHaveBeenCalled();
  });

  it('passes an error on and is ready again', async () => {
    await expect(check.check(async () => { throw new Error('bad'); })).rejects.toThrow('bad');
    expect(check.running()).toBe(false);
  });

  it('counts only the newest check, and releases what an older one opened', async () => {
    const [a, b] = [later<string>(), later<string>()];
    const release = vi.fn();
    const old = check.check(a.work, release);
    const newest = check.check(b.work, release);
    a.ok('old');
    expect(await old).toBe(OVERTAKEN);
    expect(release.mock.calls).toEqual([['old']]);
    expect(check.running()).toBe(true);
    b.ok('new');
    expect(await newest).toBe('new');
    expect(check.running()).toBe(false);
  });

  it('keeps the error of an older check to itself', async () => {
    const a = later<string>();
    const old = check.check(a.work);
    void check.check(async () => 'new');
    a.fail(new Error('late'));
    expect(await old).toBe(OVERTAKEN);
  });

  it('drops the check on cancel and when the page is left', async () => {
    for (const stop of [() => check.cancel(), () => page.destroy()]) {
      const a = later<string>();
      const release = vi.fn();
      const result = check.check(a.work, release);
      stop();
      expect(check.running()).toBe(false);
      a.ok('late');
      expect(await result).toBe(OVERTAKEN);
      expect(release).toHaveBeenCalledWith('late');
    }
  });

  it('starts a new round with every check and cancel', async () => {
    const rounds = [check.round()];
    await check.check(async () => null);
    rounds.push(check.round());
    check.cancel();
    rounds.push(check.round());
    expect(new Set(rounds).size).toBe(3);
  });
});
