import { fromBase64, toBase64, decodeUtf8, utf8 } from '../../hash/domain/hash-format';

export class SealError extends Error {}

const MAGIC = [0x4d, 0x52, 0x50, 0x48]; // "MRPH"
const VERSION = 1;
export const ITERATIONS = 600_000;
const MIN_ITERATIONS = 100_000;
const MAX_ITERATIONS = 5_000_000;
export const MAX_TEXT = 1_000_000;
const SALT = 16;
const IV = 12;
const HEADER = MAGIC.length + 1 + 4 + SALT + IV;

function subtle(): SubtleCrypto {
  if (!globalThis.crypto?.subtle) throw new SealError('Encryption needs a secure connection. Open Morph over https (or on localhost) and try again.');
  return crypto.subtle;
}

async function key(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const s = subtle();
  const base = await s.importKey('raw', utf8(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return s.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** AES-256-GCM with a key from PBKDF2-SHA256. Output is one Base64 string holding everything needed to decrypt. */
export async function encryptText(text: string, password: string, iterations = ITERATIONS): Promise<string> {
  if (password === '') throw new SealError('Enter a password.');
  if (iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) throw new SealError('Unsupported number of rounds.');
  if (text.length > MAX_TEXT) throw new SealError('That text is too long for this page.');
  const salt = crypto.getRandomValues(new Uint8Array(SALT));
  const iv = crypto.getRandomValues(new Uint8Array(IV));
  const k = await key(password, salt, iterations);
  const head = new Uint8Array(HEADER);
  head.set(MAGIC, 0);
  head[4] = VERSION;
  new DataView(head.buffer).setUint32(5, iterations, false);
  head.set(salt, 9);
  head.set(iv, 9 + SALT);
  // The header is authenticated too, so it cannot be altered without detection.
  const cipher = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: head }, k, utf8(text)));
  const out = new Uint8Array(HEADER + cipher.length);
  out.set(head, 0);
  out.set(cipher, HEADER);
  return toBase64(out);
}

export async function decryptText(token: string, password: string): Promise<string> {
  if (password === '') throw new SealError('Enter the password.');
  let data: Uint8Array<ArrayBuffer>;
  try {
    data = fromBase64(token);
  } catch {
    throw new SealError('This is not text made by Morph. It should be one long line of letters and digits.');
  }
  if (data.length < HEADER + 16 || MAGIC.some((b, i) => data[i] !== b) || data[4] !== VERSION) {
    throw new SealError('This is not text made by Morph, or it was cut short.');
  }
  const iterations = new DataView(data.buffer).getUint32(5, false);
  if (iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) throw new SealError('This text uses settings Morph does not accept.');
  const salt = data.slice(9, 9 + SALT);
  const iv = data.slice(9 + SALT, HEADER);
  const k = await key(password, salt, iterations);
  try {
    return decodeUtf8(new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv, additionalData: data.slice(0, HEADER) }, k, data.slice(HEADER))));
  } catch {
    throw new SealError('Wrong password, or the text was changed.');
  }
}
