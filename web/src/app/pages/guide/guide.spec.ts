import { describe, expect, it } from 'vitest';
import { countDone, detectDevice, INSTALL_EXTRAS, INSTALL_GUIDES, isDone, parseDone, RECIPES, STEPS, toggleDone } from './guide';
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

describe('detectDevice', () => {
  const ua = {
    chrome: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36',
    edge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36 Edg/130.0',
    android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36',
    samsung: 'Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 SamsungBrowser/25.0 Chrome/121.0 Mobile Safari/537.36',
    ios: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1',
    mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.5 Safari/605.1.15',
    firefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Gecko/20100101 Firefox/130.0',
  };
  it('recognises the common browsers', () => {
    expect(detectDevice(ua.chrome)).toBe('chrome');
    expect(detectDevice(ua.edge)).toBe('edge');
    expect(detectDevice(ua.android)).toBe('android');
    expect(detectDevice(ua.samsung)).toBe('samsung');
    expect(detectDevice(ua.ios)).toBe('ios');
    expect(detectDevice(ua.mac)).toBe('safari-mac');
    expect(detectDevice(ua.firefox)).toBe('firefox');
  });
  it('shows no browser as yours when it is unknown', () => {
    expect(detectDevice('')).toBeNull();
    expect(detectDevice(ua.chrome + ' OPR/110.0')).toBeNull();
    expect(detectDevice(ua.chrome.replace('Chrome/130.0', 'EdgA/130.0') + ' Android')).toBe('android');
    expect(detectDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5) CriOS/130 Mobile Safari/604.1')).toBe('ios');
  });
  it('has install texts in the Polish dictionary', async () => {
    const { dict } = await import('../../core/i18n/lang/pl/tools/guide');
    for (const g of INSTALL_GUIDES) for (const t of [g.name, ...g.steps]) expect(dict[t], t).toBeTruthy();
    for (const t of Object.values(INSTALL_EXTRAS)) expect(dict[t], t).toBeTruthy();
  });
  it('treats an iPad that reports as a Mac as iOS', () => {
    expect(detectDevice(ua.mac, 5)).toBe('ios');
  });
  it('has a guide with steps for every device', () => {
    for (const g of INSTALL_GUIDES) expect(g.steps.length).toBeGreaterThanOrEqual(3);
  });
});
