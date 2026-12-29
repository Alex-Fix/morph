import { describe, expect, it } from 'vitest';
import { cleanPutbackId, putbackRequest, validatePutbackResponse, MAX_IMAGE_BYTES, MAX_TEXT_BYTES, decodeBase64, imageName, parseFragment, requestFor, sizeBand, validateResponse, withoutFragment } from './extension-protocol';

const b64 = (bytes: number[]) => btoa(String.fromCharCode(...bytes));
const PNG = [0x89, 0x50, 0x4e, 0x47, 1, 2, 3];
const ok = (extra: object) => ({ ok: true, v: 1, ...extra });

describe('parseFragment', () => {
  it('reads the id and the tool', () => {
    expect(parseFragment('#x=abcDEF0123456789_-xyz&tool=json')).toEqual({ id: 'abcDEF0123456789_-xyz', tool: 'json' });
    expect(parseFragment('#x=abcDEF0123456789_-xyz')).toEqual({ id: 'abcDEF0123456789_-xyz', tool: undefined });
  });
  it('refuses a missing, short, odd or oversized id, and drops an odd tool', () => {
    for (const h of ['', '#', '#x=', '#x=short', '#x=abc def0123456789ab', '#y=abcDEF0123456789_-xyz', '#x=' + 'a'.repeat(65)]) expect(parseFragment(h), h).toBeNull();
    expect(parseFragment('#x=abcDEF0123456789_-xyz&tool=<script>')?.tool).toBeUndefined();
    expect(parseFragment('#x=abcDEF0123456789_-xyz&tool=' + 'a'.repeat(40))?.tool).toBeUndefined();
  });
  it('removes the fragment from the address', () => {
    expect(withoutFragment({ pathname: '/uk/open', search: '?a=1' })).toBe('/uk/open?a=1');
  });
  it('builds the request of the protocol', () => {
    expect(requestFor('abc')).toEqual({ v: 1, type: 'morph.take', id: 'abc' });
  });
});

describe('decodeBase64', () => {
  it('decodes and checks the size before decoding', () => {
    expect(Array.from(decodeBase64(b64([1, 2, 3, 4]), 10) as Uint8Array)).toEqual([1, 2, 3, 4]);
    expect(decodeBase64(b64([1, 2, 3, 4]), 3)).toBe('too_large');
    expect(decodeBase64('A'.repeat(4_000_000), 1000)).toBe('too_large');
  });
  it('refuses damaged base64', () => {
    for (const s of ['abc', 'ab=c', 'a b c d', 'AAA*', '=AAA', 'AA==AA==', 'data:image/png;base64,AAAA']) expect(decodeBase64(s, 100), s).toBeNull();
  });
});

describe('validateResponse', () => {
  it('takes via only as page, link or entered, and for an image only as entered', () => {
    const arr = (via: unknown) => { const r = validateResponse(ok({ kind: 'text', text: 'https://a.example/', via })); return r.ok ? (r.arrival as { via?: string }).via : 'bad'; };
    expect(arr('page')).toBe('page');
    expect(arr('link')).toBe('link');
    expect(arr('entered')).toBe('entered');
    const image = (via: unknown) => { const r = validateResponse(ok({ kind: 'image', mime: 'image/png', base64: btoa('\x89PNG\r\n\x1a\n'), via })); return r.ok ? r.arrival.via : 'bad'; };
    expect(image('entered')).toBe('entered');
    expect(image('page')).toBeUndefined();
    expect(arr('other')).toBeUndefined();
    expect(arr({})).toBeUndefined();
  });

  it('accepts text and keeps the host and tool', () => {
    const r = validateResponse(ok({ kind: 'text', text: '{"a":1}', tool: 'json', source: { host: 'example.com' } }));
    expect(r).toEqual({ ok: true, arrival: { kind: 'text', text: '{"a":1}', tool: 'json', host: 'example.com' } });
  });
  it('drops a host that is not a plain host name', () => {
    for (const host of ['<img src=x>', 'a b', 'https://x.com/p', '', 'x'.repeat(300), 5]) {
      const r = validateResponse(ok({ kind: 'text', text: 'x', source: { host } }));
      expect(r.ok && r.arrival.host, String(host)).toBeFalsy();
    }
  });
  it('accepts an image of each allowed type that fits its type', () => {
    const sigs: Record<string, number[]> = {
      'image/png': PNG, 'image/jpeg': [0xff, 0xd8, 0xff, 0xe0], 'image/gif': [0x47, 0x49, 0x46, 0x38, 0x39], 'image/bmp': [0x42, 0x4d, 0, 0],
      'image/webp': [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50], 'image/avif': [0, 0, 0, 0x1c, 0x66, 0x74, 0x79, 0x70],
    };
    for (const [mime, bytes] of Object.entries(sigs)) {
      const r = validateResponse(ok({ kind: 'image', mime, base64: b64(bytes), name: 'p' }));
      expect(r.ok, mime).toBe(true);
      if (r.ok && r.arrival.kind === 'image') expect(r.arrival.bytes.length).toBe(bytes.length);
    }
  });
  it('refuses a mime outside the allow-list (such as SVG) and bytes that do not fit the type', () => {
    expect(validateResponse(ok({ kind: 'image', mime: 'image/svg+xml', base64: b64(PNG) }))).toEqual({ ok: false, error: 'unreadable' });
    expect(validateResponse(ok({ kind: 'image', mime: 'text/html', base64: b64(PNG) }))).toEqual({ ok: false, error: 'unreadable' });
    expect(validateResponse(ok({ kind: 'image', mime: 'image/jpeg', base64: b64(PNG) }))).toEqual({ ok: false, error: 'unreadable' });
  });
  it('treats damaged or empty base64 as an unreadable image', () => {
    for (const base64 of ['***', '', 'abc', 5]) expect(validateResponse(ok({ kind: 'image', mime: 'image/png', base64 })), String(base64)).toEqual({ ok: false, error: 'unreadable' });
  });
  it('enforces the size caps', () => {
    expect(validateResponse(ok({ kind: 'text', text: 'a'.repeat(MAX_TEXT_BYTES) })).ok).toBe(true);
    expect(validateResponse(ok({ kind: 'text', text: 'a'.repeat(MAX_TEXT_BYTES + 1) }))).toEqual({ ok: false, error: 'too_large' });
    // 2 million characters of 3 bytes each are 6 MB
    expect(validateResponse(ok({ kind: 'text', text: '€'.repeat(2_000_000) }))).toEqual({ ok: false, error: 'too_large' });
    expect(validateResponse(ok({ kind: 'image', mime: 'image/png', base64: 'A'.repeat(Math.ceil(((MAX_IMAGE_BYTES + 3) / 3)) * 4) }))).toEqual({ ok: false, error: 'too_large' });
  });
  it('passes the extension errors through and treats everything else as unsupported', () => {
    for (const error of ['gone', 'too_large', 'unreadable', 'unsupported', 'blocked'] as const) expect(validateResponse({ ok: false, v: 1, error })).toEqual({ ok: false, error });
    expect(validateResponse({ ok: false, v: 1, error: 'boom' })).toEqual({ ok: false, error: 'unsupported' });
    for (const bad of [null, undefined, 'x', 5, [], {}, { ok: true }, { ok: true, v: 2, kind: 'text', text: 'x' }, ok({ kind: 'html', text: 'x' }), ok({ kind: 'text', text: '' }), ok({ kind: 'text', text: 5 }), { ok: 'yes', v: 1 }]) {
      expect(validateResponse(bad), JSON.stringify(bad)).toEqual({ ok: false, error: 'unsupported' });
    }
  });
});

describe('imageName', () => {
  it('keeps a safe name that fits the type and fixes the rest', () => {
    expect(imageName('photo.jpg', 'image/jpeg')).toBe('photo.jpg');
    expect(imageName('photo.JPEG', 'image/jpeg')).toBe('photo.JPEG');
    expect(imageName('photo', 'image/png')).toBe('photo.png');
    expect(imageName('photo.php', 'image/png')).toBe('photo.png');
    expect(imageName('../../etc/passwd', 'image/png')).toBe('image.png');
    expect(imageName('<b>x</b>.png', 'image/png')).toBe('bxb.png');
    expect(imageName(undefined, 'image/webp')).toBe('image.webp');
    expect(imageName('.hidden', 'image/gif')).toBe('image.gif');
    expect(imageName('a'.repeat(200) + '.png', 'image/png').length).toBeLessThanOrEqual(84);
  });
});

describe('sizeBand', () => {
  it('never reports an exact size', () => {
    expect(sizeBand(0)).toBe(0);
    expect(sizeBand(500)).toBe(0);
    expect(sizeBand(1024)).toBe(1024);
    expect(sizeBand(5000)).toBe(4096);
    expect(sizeBand(1_000_000)).toBe(262144);
  });
});

describe('put-back', () => {
  const PB = 'Abc_-Abc_-Abc_-Abc_-12';
  it('reads the one-time id of a text answer, and only if it is shaped like one', () => {
    expect(validateResponse(ok({ kind: 'text', text: 'hi', putback: { id: PB } }))).toMatchObject({ ok: true, arrival: { putback: PB } });
    for (const bad of [{ id: 'short' }, { id: 5 }, 'x', null, { id: PB + '!' }, { id: PB + 'A' }]) {
      expect(validateResponse(ok({ kind: 'text', text: 'hi', putback: bad }))).toMatchObject({ ok: true, arrival: { putback: undefined } });
    }
    expect(cleanPutbackId(undefined)).toBeUndefined();
  });

  it('builds the request and checks the answer strictly', () => {
    expect(putbackRequest(PB, 'x')).toEqual({ v: 1, type: 'morph.putback', id: PB, text: 'x' });
    expect(validatePutbackResponse({ ok: true, v: 1 })).toEqual({ ok: true });
    expect(validatePutbackResponse({ ok: false, v: 1, error: 'inactive' })).toEqual({ ok: false, error: 'inactive' });
    expect(validatePutbackResponse({ ok: false, v: 1, error: 'nope' })).toEqual({ ok: false, error: 'unsupported' });
    expect(validatePutbackResponse({ ok: true, v: 2 })).toEqual({ ok: false, error: 'unsupported' });
    expect(validatePutbackResponse({ ok: 'yes', v: 1 })).toEqual({ ok: false, error: 'unsupported' });
    expect(validatePutbackResponse(undefined)).toEqual({ ok: false, error: 'unsupported' });
  });
});
