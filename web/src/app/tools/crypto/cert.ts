export class CertError extends Error {}

export interface CertInfo {
  kind: 'certificate' | 'certificate request' | 'public key';
  version?: number;
  serial?: string;
  signature?: string;
  issuer?: string;
  subject?: string;
  notBefore?: Date;
  notAfter?: Date;
  keyAlgorithm: string;
  keyDetail?: string;
  alternativeNames: string[];
  isCa?: boolean;
  der: Uint8Array<ArrayBuffer>;
}

const MAX_PEM = 100_000;

const NAME_OIDS: Record<string, string> = {
  '2.5.4.3': 'CN', '2.5.4.6': 'C', '2.5.4.7': 'L', '2.5.4.8': 'ST', '2.5.4.10': 'O', '2.5.4.11': 'OU', '2.5.4.5': 'serialNumber',
  '1.2.840.113549.1.9.1': 'emailAddress', '0.9.2342.19200300.100.1.25': 'DC',
};
const SIG_OIDS: Record<string, string> = {
  '1.2.840.113549.1.1.5': 'SHA-1 with RSA', '1.2.840.113549.1.1.11': 'SHA-256 with RSA', '1.2.840.113549.1.1.12': 'SHA-384 with RSA',
  '1.2.840.113549.1.1.13': 'SHA-512 with RSA', '1.2.840.10045.4.3.2': 'ECDSA with SHA-256', '1.2.840.10045.4.3.3': 'ECDSA with SHA-384',
  '1.2.840.10045.4.3.4': 'ECDSA with SHA-512', '1.3.101.112': 'Ed25519',
};
const KEY_OIDS: Record<string, string> = { '1.2.840.113549.1.1.1': 'RSA', '1.2.840.10045.2.1': 'EC', '1.3.101.112': 'Ed25519', '1.3.101.110': 'X25519' };
const CURVES: Record<string, string> = { '1.2.840.10045.3.1.7': 'P-256', '1.3.132.0.34': 'P-384', '1.3.132.0.35': 'P-521' };

interface Node { tag: number; start: number; body: number; end: number }

function read(b: Uint8Array, pos: number, limit = b.length): Node {
  if (pos + 2 > limit) throw new CertError('This is not a valid certificate (it ends too early).');
  const tag = b[pos];
  let len = b[pos + 1];
  let body = pos + 2;
  if (len & 0x80) {
    const n = len & 0x7f;
    if (n === 0 || n > 4 || body + n > limit) throw new CertError('This is not a valid certificate (bad length).');
    len = 0;
    for (let i = 0; i < n; i++) len = len * 256 + b[body + i];
    body += n;
  }
  if (body + len > limit) throw new CertError('This is not a valid certificate (it ends too early).');
  return { tag, start: pos, body, end: body + len };
}

function children(b: Uint8Array, n: Node): Node[] {
  const out: Node[] = [];
  for (let p = n.body; p < n.end; ) {
    const c = read(b, p, n.end);
    out.push(c);
    p = c.end;
  }
  return out;
}

function oid(b: Uint8Array, n: Node): string {
  const parts: number[] = [];
  let v = 0;
  for (let i = n.body; i < n.end; i++) {
    v = v * 128 + (b[i] & 0x7f);
    if (!(b[i] & 0x80)) { parts.push(v); v = 0; }
  }
  const first = parts.shift() ?? 0;
  return [Math.min(2, Math.floor(first / 40)), first - 40 * Math.min(2, Math.floor(first / 40)), ...parts].join('.');
}

function text(b: Uint8Array, n: Node): string {
  const bytes = b.slice(n.body, n.end);
  if (n.tag === 0x1e) { // BMPString
    let s = '';
    for (let i = 0; i + 1 < bytes.length; i += 2) s += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
    return s;
  }
  return new TextDecoder(n.tag === 0x14 ? 'latin1' : 'utf-8').decode(bytes);
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();
}

function name(b: Uint8Array, n: Node): string {
  const parts: string[] = [];
  for (const rdn of children(b, n)) {
    // Several values in one RDN (CN=a + OU=b) are written with " + ", as openssl does.
    parts.push(children(b, rdn).map((atv) => {
      const [o, v] = children(b, atv);
      return `${NAME_OIDS[oid(b, o)] ?? oid(b, o)}=${text(b, v).replace(/([,\\+])/g, '\\$1')}`;
    }).join(' + '));
  }
  return parts.join(', ');
}

function time(b: Uint8Array, n: Node): Date {
  const s = text(b, n);
  const m = n.tag === 0x17 ? /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?Z$/.exec(s) : /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?Z$/.exec(s);
  if (!m) throw new CertError('This certificate has a date in an unknown format.');
  let y = Number(m[1]);
  if (n.tag === 0x17) y += y >= 50 ? 1900 : 2000;
  return new Date(Date.UTC(y, Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] ?? 0)));
}

function ip(bytes: Uint8Array): string {
  if (bytes.length === 4) return Array.from(bytes).join('.');
  const g: string[] = [];
  for (let i = 0; i + 1 < bytes.length; i += 2) g.push(((bytes[i] << 8) | bytes[i + 1]).toString(16));
  return g.join(':');
}

function keyInfo(b: Uint8Array, spki: Node): { algorithm: string; detail?: string } {
  const [alg, bits] = children(b, spki);
  const [algOid, param] = children(b, alg);
  const id = oid(b, algOid);
  const algorithm = KEY_OIDS[id] ?? id;
  if (id === '1.2.840.113549.1.1.1') {
    // BIT STRING (leading unused-bits byte) holding SEQUENCE { modulus, exponent }.
    const seq = read(b, bits.body + 1, bits.end);
    const mod = children(b, seq)[0];
    let start = mod.body;
    while (start < mod.end - 1 && b[start] === 0) start++;
    return { algorithm, detail: `${(mod.end - start) * 8 - Math.clz32(b[start]) + 24} bits` };
  }
  if (id === '1.2.840.10045.2.1' && param) return { algorithm, detail: CURVES[oid(b, param)] ?? oid(b, param) };
  return { algorithm };
}

function altNames(b: Uint8Array, exts: Node): { names: string[]; isCa?: boolean } {
  const names: string[] = [];
  let isCa: boolean | undefined;
  for (const ext of children(b, children(b, exts)[0])) {
    const parts = children(b, ext);
    const id = oid(b, parts[0]);
    const value = parts[parts.length - 1]; // OCTET STRING wrapping the extension
    if (id === '2.5.29.17') {
      for (const gn of children(b, read(b, value.body, value.end))) {
        const v = b.slice(gn.body, gn.end);
        if (gn.tag === 0x82) names.push(`DNS: ${new TextDecoder().decode(v)}`);
        else if (gn.tag === 0x87) names.push(`IP: ${ip(v)}`);
        else if (gn.tag === 0x81) names.push(`Email: ${new TextDecoder().decode(v)}`);
        else if (gn.tag === 0x86) names.push(`URI: ${new TextDecoder().decode(v)}`);
      }
    } else if (id === '2.5.29.19') {
      const seq = children(b, read(b, value.body, value.end));
      isCa = seq.length > 0 && seq[0].tag === 0x01 && b[seq[0].body] !== 0;
    }
  }
  return { names, isCa };
}

export function pemToDer(pem: string): { label: string; der: Uint8Array<ArrayBuffer> } {
  if (pem.length > MAX_PEM) throw new CertError('That is too long to be a certificate.');
  if (/PRIVATE KEY/.test(pem)) throw new CertError('That is a private key. Never paste a private key into a web page. Paste the certificate or the public key instead.');
  const m = /-----BEGIN ([A-Z ]+)-----([\s\S]*?)-----END \1-----/.exec(pem);
  if (!m) throw new CertError('Paste a PEM block that starts with -----BEGIN CERTIFICATE----- or -----BEGIN PUBLIC KEY-----.');
  try {
    const bin = atob(m[2].replace(/\s+/g, ''));
    return { label: m[1], der: Uint8Array.from(bin, (c) => c.charCodeAt(0)) };
  } catch {
    throw new CertError('The text inside the PEM block is not valid Base64.');
  }
}

export function parseCertificate(pem: string): CertInfo {
  try {
    return parseUnchecked(pem);
  } catch (e) {
    if (e instanceof CertError) throw e;
    throw new CertError('This does not look like a valid certificate or public key.');
  }
}

function parseUnchecked(pem: string): CertInfo {
  const { label, der: whole } = pemToDer(pem);
  const root = read(whole, 0);
  const der = whole.slice(0, root.end); // ignore anything after the certificate itself
  if (root.tag !== 0x30) throw new CertError('This is not a valid certificate.');
  if (label === 'PUBLIC KEY') {
    const [alg, bits] = children(der, root);
    if (!alg || !bits || alg.tag !== 0x30 || bits.tag !== 0x03 || children(der, alg)[0]?.tag !== 0x06) throw new CertError('This is not a valid public key.');
    const k = keyInfo(der, root);
    return { kind: 'public key', keyAlgorithm: k.algorithm, keyDetail: k.detail, alternativeNames: [], der };
  }
  if (label === 'CERTIFICATE REQUEST' || label === 'NEW CERTIFICATE REQUEST') return parseRequest(der, root);
  if (label !== 'CERTIFICATE') throw new CertError(`Only certificates, certificate requests and public keys can be shown (this block is "${label}").`);
  const tbs = children(der, root)[0];
  const f = children(der, tbs);
  let i = 0;
  let version = 1;
  if (f[0].tag === 0xa0) { version = der[children(der, f[0])[0].body] + 1; i = 1; }
  const serial = f[i++];
  const sig = f[i++];
  const issuer = f[i++];
  const validity = children(der, f[i++]);
  const subject = f[i++];
  const spki = f[i++];
  const k = keyInfo(der, spki);
  const extNode = f.find((x) => x.tag === 0xa3);
  const ext = extNode ? altNames(der, extNode) : { names: [] as string[], isCa: undefined };
  return {
    kind: 'certificate',
    version,
    serial: hex(der.slice(serial.body, serial.end)).replace(/^(00)+(?=.)/, ''),
    signature: SIG_OIDS[oid(der, children(der, sig)[0])] ?? oid(der, children(der, sig)[0]),
    issuer: name(der, issuer),
    subject: name(der, subject),
    notBefore: time(der, validity[0]),
    notAfter: time(der, validity[1]),
    keyAlgorithm: k.algorithm,
    keyDetail: k.detail,
    alternativeNames: ext.names,
    isCa: ext.isCa,
    der,
  };
}

/** A certificate signing request (PKCS #10): who it is for, the key, and the names asked for. */
function parseRequest(der: Uint8Array<ArrayBuffer>, root: Node): CertInfo {
  const [info, sigAlg] = children(der, root);
  const f = children(der, info);
  // version, subject, subjectPKInfo, [0] attributes
  const version = der[f[0].body] + 1;
  const subject = name(der, f[1]);
  const k = keyInfo(der, f[2]);
  let names: string[] = [];
  const attrs = f.find((x) => x.tag === 0xa0);
  if (attrs) {
    for (const attr of children(der, attrs)) {
      const kids = children(der, attr);
      if (kids.length < 2 || children(der, kids[1]).length === 0) continue;
      if (oid(der, kids[0]) === '1.2.840.113549.1.9.14') names = altNames(der, kids[1]).names; // extensionRequest
    }
  }
  const sigOid = oid(der, children(der, sigAlg)[0]);
  return { kind: 'certificate request', version, subject, signature: SIG_OIDS[sigOid] ?? sigOid, keyAlgorithm: k.algorithm, keyDetail: k.detail, alternativeNames: names, der };
}

/** SHA-256 fingerprint as colon-separated upper-case hex, the way browsers and openssl show it. */
export async function fingerprint(der: Uint8Array<ArrayBuffer>): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new CertError('Fingerprints need a secure connection (https).');
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', der));
  return Array.from(h, (x) => x.toString(16).padStart(2, '0')).join(':').toUpperCase();
}
