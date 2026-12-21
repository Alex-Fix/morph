import { RawFile } from './archive-model';

const enc = new TextEncoder();

function put(h: Uint8Array, at: number, s: string | Uint8Array, max: number) {
  const b = typeof s === 'string' ? enc.encode(s) : s;
  h.set(b.subarray(0, max), at);
}

function header(name: string, size: number, type: string, mtime: number): Uint8Array {
  const h = new Uint8Array(512);
  put(h, 0, name, 100);
  put(h, 100, '0000644\0', 8);
  put(h, 108, '0000000\0', 8);
  put(h, 116, '0000000\0', 8);
  put(h, 124, `${size.toString(8).padStart(11, '0')}\0`, 12);
  put(h, 136, `${mtime.toString(8).padStart(11, '0')}\0`, 12);
  h.fill(32, 148, 156);
  h[156] = type.charCodeAt(0);
  put(h, 257, 'ustar\0', 6);
  put(h, 263, '00', 2);
  let sum = 0;
  for (const x of h) sum += x;
  put(h, 148, `${sum.toString(8).padStart(6, '0')}\0 `, 8);
  return h;
}

const padTo512 = (n: number) => new Uint8Array((512 - (n % 512)) % 512);

function paxRecord(key: string, value: string): Uint8Array {
  const body = ` ${key}=${value}\n`;
  let len = enc.encode(body).length;
  // the length counts its own digits
  let total = len + String(len).length;
  if (String(total).length !== String(len).length) total = len + String(total).length;
  return enc.encode(`${total}${body}`);
}

/** A plain ustar archive. Names longer than 100 bytes (or not ASCII) get a pax header with the real name. */
export function buildTar(files: readonly RawFile[], now = new Date()): Uint8Array {
  const mtime = Math.floor(now.getTime() / 1000);
  const parts: Uint8Array[] = [];
  for (const f of files) {
    if (enc.encode(f.name).length > 100 || /[^\x20-\x7e]/.test(f.name)) {
      const rec = paxRecord('path', f.name);
      parts.push(header('PaxHeader', rec.length, 'x', mtime), rec, padTo512(rec.length));
    }
    const ascii = f.name.replace(/[^\x20-\x7e]/g, '_').slice(0, 100);
    parts.push(header(ascii, f.data.length, '0', mtime), f.data, padTo512(f.data.length));
  }
  parts.push(new Uint8Array(1024));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
