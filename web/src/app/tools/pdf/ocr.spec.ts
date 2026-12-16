import { describe, expect, it } from 'vitest';
import { ToolAbortedError, ToolError } from '../../core/tool-runner/tool-runner';
import { abortable, checkLanguageData } from './ocr';
import { ocrLangUrl } from './ocr-assets';

const reply = (init: ResponseInit, body = ''): typeof fetch => (() => Promise.resolve(new Response(body, init))) as typeof fetch;

describe('checkLanguageData', () => {
  it('accepts a served file', async () => {
    await expect(checkLanguageData('eng', reply({ status: 200, headers: { 'content-type': 'application/gzip' } }))).resolves.toBeUndefined();
  });
  it('asks for the file of that language, without cookies', async () => {
    let seen: { url: string; init?: RequestInit } | null = null;
    const fetcher = ((url: string, init?: RequestInit) => { seen = { url, init }; return Promise.resolve(new Response('', { status: 200 })); }) as typeof fetch;
    await checkLanguageData('pol', fetcher);
    expect(seen!.url).toBe(ocrLangUrl('pol'));
    expect(seen!.init).toMatchObject({ method: 'HEAD', credentials: 'omit' });
  });
  it('says "not installed" for a 404', async () => {
    const err = await checkLanguageData('eng', reply({ status: 404 })).catch((e) => e);
    expect(err).toBeInstanceOf(ToolError);
    expect(err.kind).toBe('ocr_not_installed');
  });
  it('says "not installed" when the host answers with the home page', async () => {
    await expect(checkLanguageData('eng', reply({ status: 200, headers: { 'content-type': 'text/html' } }, '<html>'))).rejects.toThrow('not installed');
  });
  it('lets the engine try when the network is down (it may have the file saved)', async () => {
    await expect(checkLanguageData('eng', (() => Promise.reject(new TypeError('offline'))) as typeof fetch)).resolves.toBeUndefined();
  });
});

describe('abortable', () => {
  it('passes the result through', async () => {
    await expect(abortable(Promise.resolve(5), new AbortController().signal)).resolves.toBe(5);
    await expect(abortable(Promise.resolve(6))).resolves.toBe(6);
  });
  it('passes errors through', async () => {
    await expect(abortable(Promise.reject(new Error('boom')), new AbortController().signal)).rejects.toThrow('boom');
  });
  it('rejects with ToolAbortedError when aborted while the work never settles', async () => {
    const ctrl = new AbortController();
    const result = abortable(new Promise<number>(() => undefined), ctrl.signal);
    ctrl.abort();
    await expect(result).rejects.toBeInstanceOf(ToolAbortedError);
  });
  it('rejects at once when the signal is already aborted', async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    await expect(abortable(Promise.resolve(1), ctrl.signal)).rejects.toBeInstanceOf(ToolAbortedError);
  });
});
