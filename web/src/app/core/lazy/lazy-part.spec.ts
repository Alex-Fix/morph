import { Component, Type, ViewContainerRef, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { lazyPart } from './lazy-part';

@Component({ selector: 'app-part', template: 'part' })
class Part {}

const load = vi.fn<() => Promise<Type<Part>>>();

@Component({ template: '<ng-container #slot />' })
class Host {
  readonly slot = viewChild.required('slot', { read: ViewContainerRef });
  readonly part = lazyPart(load, this.slot);
}

describe('lazyPart', () => {
  it('loads once by itself after the first render', async () => {
    load.mockReset().mockResolvedValue(Part);
    const f = TestBed.createComponent(Host);
    expect(load).not.toHaveBeenCalled();
    await f.whenStable();
    expect((f.nativeElement as HTMLElement).textContent).toBe('part');
    expect(f.componentInstance.part.now).toBeInstanceOf(Part);
    expect(await f.componentInstance.part.get()).toBe(f.componentInstance.part.now);
    expect(load).toHaveBeenCalledOnce();
  });

  it('gives null when it cannot be loaded, and tries again when asked', async () => {
    load.mockReset().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(Part);
    const f = TestBed.createComponent(Host);
    await f.whenStable();
    expect(f.componentInstance.part.now).toBeNull();
    expect(await f.componentInstance.part.get()).toBeInstanceOf(Part);
  });

  it('says that it is slow only while someone waits', async () => {
    let give = (_: Type<Part>) => undefined as void;
    load.mockReset().mockReturnValue(new Promise((r) => { give = r; }));
    const f = TestBed.createComponent(Host);
    const part = f.componentInstance.part;
    f.detectChanges();
    await new Promise((r) => setTimeout(r, 350));
    expect(part.slow()).toBe(false);
    const got = part.get();
    await vi.waitFor(() => expect(part.slow()).toBe(true));
    give(Part);
    expect(await got).toBeInstanceOf(Part);
    expect(part.slow()).toBe(false);
  });

  it('makes nothing after the page is gone', async () => {
    load.mockReset().mockResolvedValue(Part);
    const f = TestBed.createComponent(Host);
    const part = f.componentInstance.part.get();
    f.destroy();
    expect(await part).toBeNull();
  });
});
