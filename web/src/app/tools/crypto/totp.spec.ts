import { describe, expect, it } from 'vitest';
import { codeKey, maskOtpauth, tryCopy, base32Decode, base32Encode, buildOtpauth, codesAt, counterAt, groupCode, hotp, isOtpauth, msLeft, parseOtpauth, randomSecret, TotpError } from './totp';

const ascii = (s: string) => new TextEncoder().encode(s);
const K1 = ascii('12345678901234567890');
const K256 = ascii('12345678901234567890123456789012');
const K512 = ascii('1234567890123456789012345678901234567890123456789012345678901234');
const text = (s: string) => new TextDecoder().decode(base32Decode(s));

describe('HOTP (RFC 4226 appendix D)', () => {
  const expected = ['755224', '287082', '359152', '969429', '338314', '254676', '287922', '162583', '399871', '520489'];
  it('matches all ten test values', async () => {
    for (let i = 0; i < expected.length; i++) expect(await hotp(K1, i, 'SHA-1', 6)).toBe(expected[i]);
  });
  it('handles counters above 32 bits', async () => {
    expect(await hotp(K1, 2 ** 32 + 5, 'SHA-1', 8)).toMatch(/^\d{8}$/);
    await expect(hotp(K1, -1, 'SHA-1', 6)).rejects.toBeInstanceOf(TotpError);
  });
});

describe('TOTP (RFC 6238 appendix B, 8 digits)', () => {
  const rows: [number, string, string, string][] = [
    [59, '94287082', '46119246', '90693936'],
    [1111111109, '07081804', '68084774', '25091201'],
    [1111111111, '14050471', '67062674', '99943326'],
    [1234567890, '89005924', '91819424', '93441116'],
    [2000000000, '69279037', '90698825', '38618901'],
    [20000000000, '65353130', '77737706', '47863826'],
  ];
  it('matches SHA-1, SHA-256 and SHA-512', async () => {
    for (const [t, a, b, c] of rows) {
      expect((await codesAt(K1, t * 1000, 0, { algorithm: 'SHA-1', digits: 8, period: 30 })).current).toBe(a);
      expect((await codesAt(K256, t * 1000, 0, { algorithm: 'SHA-256', digits: 8, period: 30 })).current).toBe(b);
      expect((await codesAt(K512, t * 1000, 0, { algorithm: 'SHA-512', digits: 8, period: 30 })).current).toBe(c);
    }
  });
  it('the next code is the code of the next step', async () => {
    const o = { algorithm: 'SHA-1', digits: 8, period: 30 } as const;
    const at59 = await codesAt(K1, 59_000, 0, o);
    expect(at59.next).toBe((await codesAt(K1, 60_000, 0, o)).current);
  });
  it('shortens to 6 and 7 digits', async () => {
    expect((await codesAt(K1, 59_000, 0, { algorithm: 'SHA-1', digits: 6, period: 30 })).current).toBe('287082');
    expect((await codesAt(K1, 59_000, 0, { algorithm: 'SHA-1', digits: 7, period: 30 })).current).toBe('4287082');
  });
  it('rejects bad options', async () => {
    await expect(codesAt(K1, 0, 0, { algorithm: 'SHA-1', digits: 9, period: 30 })).rejects.toBeInstanceOf(TotpError);
    await expect(codesAt(K1, 0, 0, { algorithm: 'SHA-1', digits: 6, period: 14 })).rejects.toBeInstanceOf(TotpError);
    await expect(codesAt(K1, 0, 0, { algorithm: 'SHA-1', digits: 6, period: 121 })).rejects.toBeInstanceOf(TotpError);
    await expect(codesAt(K1, 0, 0, { algorithm: 'SHA-1', digits: 6, period: 30.5 })).rejects.toBeInstanceOf(TotpError);
  });
});

describe('countdown and drift', () => {
  it('changes exactly at the period boundary', () => {
    expect(counterAt(29_999, 0, 30)).toBe(0);
    expect(counterAt(30_000, 0, 30)).toBe(1);
    expect(msLeft(29_999, 0, 30)).toBe(1);
    expect(msLeft(30_000, 0, 30)).toBe(30_000);
    expect(msLeft(0, 0, 30)).toBe(30_000);
    expect(msLeft(15_500, 0, 30)).toBe(14_500);
  });
  it('works for other periods', () => {
    expect(counterAt(59_999, 0, 60)).toBe(0);
    expect(counterAt(60_000, 0, 15)).toBe(4);
    expect(msLeft(7_000, 0, 15)).toBe(8_000);
  });
  it('applies the time offset in seconds, also negative', () => {
    expect(counterAt(0, 30, 30)).toBe(1);
    expect(counterAt(30_000, -1, 30)).toBe(0);
    expect(msLeft(10_000, 5, 30)).toBe(15_000);
    expect(msLeft(10_000, -15, 30)).toBe(5_000); // before 1970 still counts down correctly
  });
  it('a code with drift equals the code at the shifted time', async () => {
    const o = { algorithm: 'SHA-1', digits: 8, period: 30 } as const;
    expect((await codesAt(K1, 29_000, 30, o)).current).toBe('94287082'); // 29 s + 30 s = 59 s
    expect((await codesAt(K1, 89_000, -30, o)).current).toBe('94287082');
  });
});

describe('Base32', () => {
  it('decodes the RFC 4648 vectors', () => {
    const v: [string, string][] = [['', ''], ['MY======', 'f'], ['MZXQ====', 'fo'], ['MZXW6===', 'foo'], ['MZXW6YQ=', 'foob'], ['MZXW6YTB', 'fooba'], ['MZXW6YTBOI======', 'foobar']];
    for (const [enc, plain] of v) if (enc) expect(text(enc)).toBe(plain);
  });
  it('encodes back without padding', () => {
    expect(base32Encode(ascii('foobar'))).toBe('MZXW6YTBOI');
    expect(base32Encode(ascii('f'))).toBe('MY');
    expect(base32Encode(new Uint8Array(0))).toBe('');
  });
  it('ignores case, spaces, hyphens and optional padding', () => {
    expect(text('mzxw 6ytb-oi')).toBe('foobar');
    expect(text('MZXW6YTBOI')).toBe('foobar');
    expect(text('mzxw6ytboi======')).toBe('foobar');
    expect(text(' MZXW6YTB\n OI ')).toBe('foobar');
  });
  it('round trips random bytes of every length', () => {
    for (let n = 1; n < 40; n++) {
      const b = crypto.getRandomValues(new Uint8Array(n));
      expect([...base32Decode(base32Encode(b))]).toEqual([...b]);
    }
  });
  it('reports clear errors without echoing the input', () => {
    const bad = ['', '   ', '----', '=', 'MZXW6YT1', 'MZXW6YT!', 'M', 'MZX', 'MZXW6Y=TBOI', 'MZXW6=======', 'MZXW6YTBOI=', 'MZXW6Y8='];
    for (const s of bad) {
      let msg = '';
      try { base32Decode(s); } catch (e) { expect(e).toBeInstanceOf(TotpError); msg = (e as Error).message; }
      expect(msg, JSON.stringify(s)).not.toBe('');
      if (s.length > 3) expect(msg).not.toContain(s);
    }
  });
  it('generates 160-bit random secrets', () => {
    const s = randomSecret();
    expect(s).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Decode(s).length).toBe(20);
    expect(randomSecret()).not.toBe(s);
  });
});

describe('otpauth links', () => {
  it('reads every parameter', () => {
    const r = parseOtpauth('otpauth://totp/Example:alice@example.com?secret=JBSWY3DPEHPK3PXP&issuer=Example&algorithm=SHA256&digits=8&period=60');
    expect(r).toEqual({ secret: 'JBSWY3DPEHPK3PXP', issuer: 'Example', account: 'alice@example.com', algorithm: 'SHA-256', digits: 8, period: 60 });
  });
  it('uses the defaults for missing parameters', () => {
    const r = parseOtpauth('otpauth://totp/bob?secret=jbsw y3dp');
    expect(r).toMatchObject({ secret: 'JBSWY3DP', issuer: '', account: 'bob', algorithm: 'SHA-1', digits: 6, period: 30 });
  });
  it('decodes percent-encoding in the label and parameters', () => {
    const r = parseOtpauth('otpauth://totp/ACME%20Co:john.doe%40email.com?secret=JBSWY3DPEHPK3PXP&issuer=ACME%20Co');
    expect(r.issuer).toBe('ACME Co');
    expect(r.account).toBe('john.doe@email.com');
    expect(parseOtpauth('otpauth://totp/Big%3A%20Corp%20Ltd?secret=JBSWY3DP')).toMatchObject({ issuer: 'Big', account: 'Corp Ltd' });
  });
  it('takes the issuer from the label or from the parameter, the parameter winning', () => {
    expect(parseOtpauth('otpauth://totp/Label:me?secret=JBSWY3DP').issuer).toBe('Label');
    expect(parseOtpauth('otpauth://totp/me?secret=JBSWY3DP&issuer=Param').issuer).toBe('Param');
    expect(parseOtpauth('otpauth://totp/Label:me?secret=JBSWY3DP&issuer=Param')).toMatchObject({ issuer: 'Param', account: 'me' });
  });
  it('accepts a lower-case scheme variants and surrounding spaces', () => {
    expect(isOtpauth('  OTPAUTH://totp/x?secret=JBSWY3DP')).toBe(true);
    expect(isOtpauth('JBSWY3DP')).toBe(false);
    expect(parseOtpauth('  OTPAUTH://TOTP/x?secret=JBSWY3DP&algorithm=sha512 ').algorithm).toBe('SHA-512');
  });
  it('rejects bad links with clear errors', () => {
    const bad = [
      'otpauth://hotp/x?secret=JBSWY3DP&counter=1',
      'otpauth://foo/x?secret=JBSWY3DP',
      'otpauth://totp/x',
      'otpauth://totp/x?secret=',
      'otpauth://totp/x?secret=JBSWY3D1',
      'otpauth://totp/x?secret=JBSWY3DP&algorithm=MD5',
      'otpauth://totp/x?secret=JBSWY3DP&digits=9',
      'otpauth://totp/x?secret=JBSWY3DP&digits=abc',
      'otpauth://totp/x?secret=JBSWY3DP&period=0',
      'otpauth://totp/x?secret=JBSWY3DP&period=300',
      'otpauth://totp/x?secret=JBSWY3DP&period=1.5',
      'otpauth://totp/%E0%A4%A?secret=JBSWY3DP',
      'https://example.com/?secret=JBSWY3DP',
    ];
    for (const u of bad) expect(() => parseOtpauth(u), u).toThrow(TotpError);
  });
  it('never puts the secret into an error message', () => {
    try { parseOtpauth('otpauth://totp/x?secret=JBSWY3DPEHPK3PXP&digits=99'); expect.unreachable(); } catch (e) { expect((e as Error).message).not.toContain('JBSWY3DP'); }
  });
  it('builds a link that parses back', () => {
    const o = { secret: 'jbsw y3dp', issuer: 'ACME Co', account: 'a@b.c', algorithm: 'SHA-512', digits: 8, period: 45 } as const;
    const u = buildOtpauth(o);
    expect(u).toBe('otpauth://totp/ACME%20Co:a%40b.c?secret=JBSWY3DP&issuer=ACME%20Co&algorithm=SHA512&digits=8&period=45');
    expect(parseOtpauth(u)).toEqual({ ...o, secret: 'JBSWY3DP' });
    expect(buildOtpauth({ ...o, issuer: '', account: '' })).toContain('/account?');
  });
});

describe('groupCode', () => {
  it('splits in two for reading', () => {
    expect(groupCode('123456')).toBe('123 456');
    expect(groupCode('1234567')).toBe('1234 567');
    expect(groupCode('12345678')).toBe('1234 5678');
  });
});

describe('otpauth edge cases', () => {
  it('rejects repeated parameters', () => {
    for (const q of ['secret=JBSWY3DP&secret=JBSWY3DP', 'secret=JBSWY3DP&period=30&period=60', 'secret=JBSWY3DP&digits=6&digits=8', 'secret=JBSWY3DP&algorithm=SHA1&algorithm=SHA256', 'secret=JBSWY3DP&issuer=A&issuer=B']) {
      expect(() => parseOtpauth('otpauth://totp/x?' + q), q).toThrow(TotpError);
    }
  });
  it('splits the label on the first literal colon before decoding', () => {
    expect(parseOtpauth('otpauth://totp/Big%3AIssuer:me?secret=JBSWY3DP')).toMatchObject({ issuer: 'Big:Issuer', account: 'me' });
    expect(parseOtpauth('otpauth://totp/Big%3Ame?secret=JBSWY3DP')).toMatchObject({ issuer: 'Big', account: 'me' });
  });
  it('does not turn a literal + in the secret into a space', () => {
    expect(() => parseOtpauth('otpauth://totp/x?secret=JBSW+Y3DP')).toThrow(TotpError);
    expect(parseOtpauth('otpauth://totp/x?secret=JBSW%20Y3DP').secret).toBe('JBSWY3DP');
  });
  it('accepts non-zero trailing bits (lenient on purpose)', () => {
    expect(() => base32Decode('JBSWY3DZ')).not.toThrow();
  });
});

describe('link masking', () => {
  const link = 'otpauth://totp/A:b?secret=JBSWY3DPEHPK3PXP&issuer=A&digits=6';
  it('hides the secret and nothing else', () => {
    const m = maskOtpauth(link);
    expect(m).not.toContain('JBSWY3DP');
    expect(m).toContain('issuer=A&digits=6');
    expect(m).toContain('secret=\u2022');
  });
});

describe('stale code key', () => {
  const o = { algorithm: 'SHA-1', digits: 6, period: 30 } as const;
  it('changes with every input', () => {
    const base = codeKey('AAAA', o, 5, 0);
    expect(codeKey('AAAA', o, 5, 0)).toBe(base);
    for (const k of [codeKey('AAAB', o, 5, 0), codeKey('AAAA', { ...o, algorithm: 'SHA-256' }, 5, 0), codeKey('AAAA', { ...o, digits: 8 }, 5, 0),
      codeKey('AAAA', { ...o, period: 60 }, 5, 0), codeKey('AAAA', o, 6, 0), codeKey('AAAA', o, 5, 1)]) expect(k).not.toBe(base);
  });
  it('an empty (wiped) secret never matches a real one', () => {
    expect(codeKey('', o, 5, 0)).not.toBe(codeKey('AAAA', o, 5, 0));
  });
});

describe('tryCopy', () => {
  it('reports success and failure without rejecting', async () => {
    expect(await tryCopy(async () => undefined)).toBe(true);
    expect(await tryCopy(() => Promise.reject(new Error('denied')))).toBe(false);
    expect(await tryCopy(() => { throw new Error('sync'); })).toBe(false);
  });
});
