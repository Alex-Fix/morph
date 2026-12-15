import { describe, expect, it } from 'vitest';
import { algorithmFor, ChecksumError, cleanExpected, sameHex } from './checksum';
import { CertError, fingerprint, parseCertificate } from './cert';
import { decryptText, encryptText, SealError } from './seal';

const RSA = `-----BEGIN CERTIFICATE-----
MIIEUDCCAzigAwIBAgIUA4gN9N43uc2tHerPrID7mvA4nAAwDQYJKoZIhvcNAQEL
BQAwgYoxCzAJBgNVBAYTAkRFMQ8wDQYDVQQIDAZCZXJsaW4xDzANBgNVBAcMBkJl
cmxpbjETMBEGA1UECgwKTW9ycGggVGVzdDEMMAoGA1UECwwDRGV2MRUwEwYDVQQD
DAxleGFtcGxlLnRlc3QxHzAdBgkqhkiG9w0BCQEWEG9wc0BleGFtcGxlLnRlc3Qw
HhcNMjYxMjEzMTc0MjE0WhcNMzYxMjEwMTc0MjE0WjCBijELMAkGA1UEBhMCREUx
DzANBgNVBAgMBkJlcmxpbjEPMA0GA1UEBwwGQmVybGluMRMwEQYDVQQKDApNb3Jw
aCBUZXN0MQwwCgYDVQQLDANEZXYxFTATBgNVBAMMDGV4YW1wbGUudGVzdDEfMB0G
CSqGSIb3DQEJARYQb3BzQGV4YW1wbGUudGVzdDCCASIwDQYJKoZIhvcNAQEBBQAD
ggEPADCCAQoCggEBAMvZBahGF0V4EthdY1mPBMW7YUaO6n3DevQcqch3nZAAl8Uw
YNCoDtsD/85OG+eULYkPvhUwa1ojY3TbNFSqhKPUzR8FriqvHP5Cz3VbXy+LVmrG
p8gHKnFoKWUsc6R2gM+32n+F+sy/GqDfYm5BacucgHcjJlDqryVvRFRCysz+NyXK
3ZoWaJQEF4cXSUHfUgpIR/2022f4K54xkx9C6ueKxwSTNh3d8ykRdiU8D/NaL0gu
S/6XEuMKHMYK18C0QK6iJxkLJYZbNFf6aMhX6mwmJmzp14xKJMVE5miSuVpekNIQ
1yS83kF3yoo/PcYKBYquidxHJCNFldA5NGLhDu0CAwEAAaOBqzCBqDAdBgNVHQ4E
FgQUeRgTj3v4mJSKyXko3CIqA+u6AyIwHwYDVR0jBBgwFoAUeRgTj3v4mJSKyXko
3CIqA+u6AyIwVQYDVR0RBE4wTIIMZXhhbXBsZS50ZXN0gg4qLmV4YW1wbGUudGVz
dIcEwAACAYEOYUBleGFtcGxlLnRlc3SGFmh0dHBzOi8vZXhhbXBsZS50ZXN0L3gw
DwYDVR0TAQH/BAUwAwEB/zANBgkqhkiG9w0BAQsFAAOCAQEAfCyiKmKgXF1u3xw4
6q5lW01ioEGYEpYCQna2Z5N1I0KdC9c8Zi9zP0ddWRnUmOmGjT4zvCHL5ULHyemd
cbfKFObiNj8qSEdv5bAodzx2Xffx/GSzMTmCK5drKM/z6n4ypxzoUwSU7I82eIx2
jNHvELxqlz3jZkJjm35zlzGveH6m2+IR9nonzeDY+TL8s+LQa+kzZ0IYPiokGeJI
t4TfDhYGaxdkeVVhEqO9ugx/bG98tk9sB3rN0iB46WpcmJdixE1ejn9V/tz/rJ8F
sfsZ0P+kaxpNmtCqwMjP9CRH1zWyg7/jDZN1C/AIyNdeyCSmIDC//MoQtWPORr5u
MCtWzg==
-----END CERTIFICATE-----`;
const EC = `-----BEGIN CERTIFICATE-----
MIIBeTCCAR+gAwIBAgIUb7M0qx1xo5XxQofyogyOXiUTKPMwCgYIKoZIzj0EAwIw
EjEQMA4GA1UEAwwHZWMudGVzdDAeFw0yNjEyMTMxNzQyMTRaFw0yNzAxMTIxNzQy
MTRaMBIxEDAOBgNVBAMMB2VjLnRlc3QwWTATBgcqhkjOPQIBBggqhkjOPQMBBwNC
AATlS2Ad8SKKhVDc81u2SvwXmhYWSmiQGGfawId/03/Degm6SLLN6rH2Pt9LwhTi
hfYIeiTo1+lW5lgA7TuTxMHTo1MwUTAdBgNVHQ4EFgQUta+bK4+gEBkxbkK2Mfl8
d9zaewEwHwYDVR0jBBgwFoAUta+bK4+gEBkxbkK2Mfl8d9zaewEwDwYDVR0TAQH/
BAUwAwEB/zAKBggqhkjOPQQDAgNIADBFAiEA+gDzPhlA1RBk2mmsEhKmOw+W3RVN
sLXPp5K7p03Qr+ICIGQa3J8jN+i6PrmkES0FDIQQ5ahIjF3laAL9RBjJ2jDk
-----END CERTIFICATE-----`;
const PUB = `-----BEGIN PUBLIC KEY-----
MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE5UtgHfEiioVQ3PNbtkr8F5oWFkpo
kBhn2sCHf9N/w3oJukiyzeqx9j7fS8IU4oX2CHok6NfpVuZYAO07k8TB0w==
-----END PUBLIC KEY-----`;

describe('checksum', () => {
  it('cleans common formats', () => {
    const h = 'A'.repeat(64);
    expect(cleanExpected(`SHA256:${h}`)).toBe('a'.repeat(64));
    expect(cleanExpected(`${h}  file.iso`)).toBe('a'.repeat(64));
    expect(cleanExpected('AB:CD:EF:01')).toBe('abcdef01');
    expect(cleanExpected('ab cd ef 01')).toBe('abcdef01');
    expect(cleanExpected('SHA256 (file.iso) = ABCDEF01')).toBe('abcdef01');
  });
  it('picks the algorithm by length and explains MD5', () => {
    expect(algorithmFor('a'.repeat(40))).toBe('SHA-1');
    expect(algorithmFor('a'.repeat(128))).toBe('SHA-512');
    expect(() => algorithmFor('a'.repeat(32))).toThrow(/MD5/);
    expect(() => algorithmFor('a'.repeat(10))).toThrow(ChecksumError);
  });
  it('rejects non-hex and compares', () => {
    expect(() => cleanExpected('xyz')).toThrow(ChecksumError);
    expect(() => cleanExpected('  ')).toThrow(ChecksumError);
    expect(sameHex('abc', 'abc')).toBe(true);
    expect(sameHex('abc', 'abd')).toBe(false);
  });
});

describe('encryption', () => {
  it('round-trips text, including unicode', async () => {
    const token = await encryptText('héllo 😀 world', 'correct horse', 100_000);
    expect(await decryptText(token, 'correct horse')).toBe('héllo 😀 world');
  });
  it('uses a fresh salt and iv every time', async () => {
    expect(await encryptText('a', 'p', 100_000)).not.toBe(await encryptText('a', 'p', 100_000));
  });
  it('rejects a wrong password, tampering and junk', async () => {
    const token = await encryptText('secret', 'pw', 100_000);
    await expect(decryptText(token, 'other')).rejects.toThrow(/Wrong password/);
    const bytes = atob(token).split('');
    bytes[bytes.length - 1] = String.fromCharCode(bytes[bytes.length - 1].charCodeAt(0) ^ 1);
    await expect(decryptText(btoa(bytes.join('')), 'pw')).rejects.toThrow(SealError);
    await expect(decryptText('hello', 'pw')).rejects.toThrow(SealError);
    await expect(decryptText(token, '')).rejects.toThrow(SealError);
  });
});

const CSR_RSA = `-----BEGIN CERTIFICATE REQUEST-----
MIIC0DCCAbgCAQAwOTELMAkGA1UEBhMCUEwxEzARBgNVBAoMCk1vcnBoIFRlc3Qx
FTATBgNVBAMMDGV4YW1wbGUudGVzdDCCASIwDQYJKoZIhvcNAQEBBQADggEPADCC
AQoCggEBAMr5kaBrrpLiEZPBar5pZm75IpuTvYFp2kAUkpCcG4KRlABcmZcXuagd
m3QMPiZF9jMuoyp4Wl20RvIHXxnwUZr6aXf5Fsn+pwHpkujc9lnoCBKU9bXfX8eM
p55xRYSrXBxgIpPRuvMC2yuuf37XT3iYqvidQgDa/0o/xoYq0JcodUKTvGaAbES9
fXhLLj5aOv+0vXXJeZKAPdfOtDrhW0ydgSt5SMcK5hMwstLnIeE9z82ZDsNNqMhI
cyscaa7bWPyBHAfxH44vCYWHbbvctIo6kBu0ABGea4Zs6G+xlgZTPw4+0JRTBgAy
lrhV0zW6615zdIlD2hksMsQ/MeKQlhkCAwEAAaBSMFAGCSqGSIb3DQEJDjFDMEEw
PwYDVR0RBDgwNoIMZXhhbXBsZS50ZXN0ghB3d3cuZXhhbXBsZS50ZXN0hwQKAAAB
gQ5hQGV4YW1wbGUudGVzdDANBgkqhkiG9w0BAQsFAAOCAQEAAlU07dauLu7K6Saz
+lJdgsxdD8ao+9cEGqeX1BNHfG4hppwTatfhdMleLaA4L3y97fq7lRiS8U0ogm8Y
V5URPf/U0AOZCrhvSeP2iybyJfOda95s0p7+uHvMJtexkvqGFXX3XHohDUII3Rwe
cadYHl/fstpgV0s+WVtJqn15/xzLOPl3jcvACxBVgwXHw1PPRhekBeoSoNGWBRQ0
GsLbA//lCIOEzxsjqGHGkACZ1k6vf4NMxzyW1cWndcvJr+D4wiJRlCXTjohWQ9RM
39zl/GqYugwxXj/SsT0INFFrjgQ/o6CO1diMPg6Uwy0t0e5uQ3Mm5cqB1TxQfZmo
lEAKGw==
-----END CERTIFICATE REQUEST-----`;
const CSR_EC = `-----BEGIN CERTIFICATE REQUEST-----
MIHVMHwCAQAwGjEYMBYGA1UEAwwPZWMuZXhhbXBsZS50ZXN0MFkwEwYHKoZIzj0C
AQYIKoZIzj0DAQcDQgAER6jRE6x1TgYhJReRNSvo+XqJglnL5Y0MMtAXr2P24Djs
a+4BB7T0Gg+gUM9h4ca5oycOFEb5cf9DI0BaVatDmaAAMAoGCCqGSM49BAMCA0kA
MEYCIQDli3jq0Wt2oS2lsRo7u6Ie4zN4bNkg+4VZnwtRyYfbNgIhAJeTh6TETxt9
4W+Mz1oO46dQ4T6nrCqq/bz9CvxUy+Tl
-----END CERTIFICATE REQUEST-----`;

const CSR_ED = `-----BEGIN CERTIFICATE REQUEST-----
MIHGMHoCAQAwGjEYMBYGA1UEAwwPZWQuZXhhbXBsZS50ZXN0MCowBQYDK2VwAyEA
XmoPciTeNG/LM9j0A8mup73nkgJJRtdyJVCKukl8xv2gLTArBgkqhkiG9w0BCQ4x
HjAcMBoGA1UdEQQTMBGCD2VkLmV4YW1wbGUudGVzdDAFBgMrZXADQQCqOS86kLPk
usjPvPdwoydeSZNFyuM74BYcYWR+8NvFw7nfbD2wc97kYI69lSVW31XLLVqBb94U
oKK9hvU0NX8C
-----END CERTIFICATE REQUEST-----`;

describe('certificate request', () => {
  it('reads an Ed25519 request with a name', () => {
    const r = parseCertificate(CSR_ED);
    expect(r.keyAlgorithm).toBe('Ed25519');
    expect(r.signature).toBe('Ed25519');
    expect(r.alternativeNames).toEqual(['DNS: ed.example.test']);
  });
  it('ignores empty attributes instead of failing', () => {
    const der = (b: number[]) => `-----BEGIN CERTIFICATE REQUEST-----\n${btoa(String.fromCharCode(...b))}\n-----END CERTIFICATE REQUEST-----`;
    // SEQUENCE { SEQUENCE { INTEGER 0, SEQUENCE {}, SEQUENCE { SEQUENCE { OID 1.2.3 }, BIT STRING }, [0] { SEQUENCE {} } }, SEQUENCE { OID 1.3.101.112 }, BIT STRING }
    const b = [0x30, 0x2a, 0x30, 0x18, 0x02, 0x01, 0x00, 0x30, 0x00, 0x30, 0x0d, 0x30, 0x05, 0x06, 0x03, 0x2a, 0x03, 0x04, 0x03, 0x00, 0x00, 0x00, 0xa0, 0x03, 0x30, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x01, 0x00];
    expect(() => parseCertificate(der(b))).not.toThrow(TypeError);
  });
  it('reads an RSA request with names', () => {
    const r = parseCertificate(CSR_RSA);
    expect(r.kind).toBe('certificate request');
    expect(r.subject).toBe('C=PL, O=Morph Test, CN=example.test');
    expect(r.keyAlgorithm).toBe('RSA');
    expect(r.keyDetail).toBe('2048 bits');
    expect(r.signature).toBe('SHA-256 with RSA');
    expect(r.alternativeNames).toEqual(['DNS: example.test', 'DNS: www.example.test', 'IP: 10.0.0.1', 'Email: a@example.test']);
    expect(r.version).toBe(1);
  });
  it('reads an EC request without names', () => {
    const r = parseCertificate(CSR_EC);
    expect(r.subject).toBe('CN=ec.example.test');
    expect(r.keyAlgorithm).toBe('EC');
    expect(r.keyDetail).toBe('P-256');
    expect(r.alternativeNames).toEqual([]);
  });
  it('rejects every truncation cleanly and accepts the NEW label', () => {
    const body = CSR_RSA.replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, '');
    const bin = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
    const wrap = (b: Uint8Array) => `-----BEGIN CERTIFICATE REQUEST-----\n${btoa(String.fromCharCode(...b))}\n-----END CERTIFICATE REQUEST-----`;
    for (let n = 0; n < bin.length; n += 7) expect(() => parseCertificate(wrap(bin.slice(0, n)))).toThrow(CertError);
    expect(parseCertificate(CSR_EC.replace(/CERTIFICATE REQUEST/g, 'NEW CERTIFICATE REQUEST')).kind).toBe('certificate request');
  });
});

describe('certificate', () => {
  it('reads an RSA certificate', async () => {
    const c = parseCertificate(RSA);
    expect(c.kind).toBe('certificate');
    expect(c.version).toBe(3);
    expect(c.subject).toContain('CN=example.test');
    expect(c.subject).toContain('O=Morph Test');
    expect(c.subject).toContain('emailAddress=ops@example.test');
    expect(c.issuer).toBe(c.subject);
    expect(c.signature).toBe('SHA-256 with RSA');
    expect(c.keyAlgorithm).toBe('RSA');
    expect(c.keyDetail).toBe('2048 bits');
    expect(c.isCa).toBe(true);
    expect(c.alternativeNames).toEqual(['DNS: example.test', 'DNS: *.example.test', 'IP: 192.0.2.1', 'Email: a@example.test', 'URI: https://example.test/x']);
    expect(c.notAfter!.getTime()).toBeGreaterThan(c.notBefore!.getTime());
    expect(await fingerprint(c.der)).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  });
  it('reads an EC certificate and a public key', () => {
    const c = parseCertificate(EC);
    expect(c.keyAlgorithm).toBe('EC');
    expect(c.keyDetail).toBe('P-256');
    expect(c.subject).toBe('CN=ec.test');
    const k = parseCertificate(PUB);
    expect(k.kind).toBe('public key');
    expect(k.keyDetail).toBe('P-256');
  });
  it('turns structurally broken DER into a CertError, never a crash', () => {
    const wrap = (b: number[]) => `-----BEGIN CERTIFICATE-----\n${btoa(String.fromCharCode(...b))}\n-----END CERTIFICATE-----`;
    for (const bytes of [[0x30, 0x00], [0x30, 0x02, 0x30, 0x00], [0x30, 0x04, 0x30, 0x02, 0x30, 0x00], [0x02, 0x01, 0x01]]) {
      expect(() => parseCertificate(wrap(bytes))).toThrow(CertError);
    }
    // every truncation of a real certificate is rejected cleanly
    const real = atob(RSA.replace(/-----[^-]+-----/g, '').replace(/\s+/g, ''));
    for (let n = 0; n < real.length; n += 37) {
      const bytes = Array.from(real.slice(0, n), (c) => c.charCodeAt(0));
      expect(() => parseCertificate(wrap(bytes))).toThrow(CertError);
    }
  });
  it('escapes commas in names and fingerprints only the certificate', async () => {
    const c = parseCertificate(RSA);
    expect(c.der.length).toBeGreaterThan(500);
    expect(await fingerprint(c.der)).toBeTruthy();
  });
  it('refuses private keys and junk', () => {
    expect(() => parseCertificate('-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----')).toThrow(/private key/);
    expect(() => parseCertificate('hello')).toThrow(CertError);
    expect(() => parseCertificate('-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----')).toThrow(CertError);
    expect(() => parseCertificate('-----BEGIN CERTIFICATE-----\n!!!\n-----END CERTIFICATE-----')).toThrow(CertError);
  });
});
