import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { followTab } from './follow-tab';

const opened: string[] = [];
const busy = signal(false);
let made = 0;

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class PdfStub {
  mode = 'merge';
  constructor() { made++; followTab('pdf', (tab) => this.setMode(tab)); }
  setMode(m: string) { if (busy()) return; this.mode = m; opened.push(m); }
}
@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class HomeStub {}

async function go(url: string) {
  await TestBed.inject(Router).navigateByUrl(url);
  await settled();
}
const settled = () => vi.waitFor(() => { expect(TestBed.inject(Router).currentNavigation()).toBeNull(); expect(TestBed.inject(Location).path()).not.toContain('do='); });

beforeEach(async () => {
  opened.length = 0;
  made = 0;
  busy.set(false);
  TestBed.configureTestingModule({ providers: [provideRouter([{ path: '', component: HomeStub }, { path: 'pdf', component: PdfStub }])] });
  await RouterTestingHarness.create('/');
});

describe('?do=', () => {
  it('opens a known tab and cleans the address', async () => {
    await go('/pdf?do=sign');
    expect(opened).toEqual(['sign']);
    expect(TestBed.inject(Location).path()).toBe('/pdf');
    expect(TestBed.inject(Router).url).toBe('/pdf');
    expect(made).toBe(1);
  });
  it.each(['/pdf?do=nope', '/pdf?do=', '/pdf?do=sign&do=text', '/pdf?do=sign&do=sign', '/pdf?do=constructor', '/pdf?do=__proto__', '/pdf?do=SIGN', '/pdf?do=%3Cimg%20src%3Dx%3E'])('ignores %s and cleans the address', async (url) => {
    await go(url);
    expect(opened).toEqual([]);
    expect(TestBed.inject(Location).path()).toBe('/pdf');
  });
  it('leaves other parameters and the fragment', async () => {
    await go('/pdf?a=1&do=sign#x');
    expect(TestBed.inject(Router).url).toBe('/pdf?a=1#x');
  });
  it('works again for the same link and for someone already on the tool, without making the page anew', async () => {
    await go('/pdf');
    await go('/pdf?do=sign');
    await go('/pdf?do=text');
    await go('/pdf?do=text');
    expect(opened).toEqual(['sign', 'text', 'text']);
    expect(made).toBe(1);
  });
  it('does not come back with Back', async () => {
    TestBed.inject(Router).setUpLocationChangeListener();
    await go('/pdf?do=sign');
    TestBed.inject(Location).back();
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe('/'));
    expect(opened).toEqual(['sign']);
  });
  it('follows the rules of the page: no switch while it is busy', async () => {
    await go('/pdf');
    busy.set(true);
    await go('/pdf?do=sign');
    expect(opened).toEqual([]);
    expect(TestBed.inject(Location).path()).toBe('/pdf');
  });
});
