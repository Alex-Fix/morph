import { describe, expect, it } from 'vitest';
import { declaredZipSize } from './zip-size';

/** A minimal ZIP with one stored entry, built by hand. */
function zipWith(uncompressed: number): ArrayBuffer {
  const name = new TextEncoder().encode('a.txt');
  const cd = new DataView(new ArrayBuffer(46 + name.length));
  cd.setUint32(0, 0x02014b50, true);
  cd.setUint32(24, uncompressed, true);
  cd.setUint16(28, name.length, true);
  const eocd = new DataView(new ArrayBuffer(22));
  eocd.setUint32(0, 0x06054b50, true);
  eocd.setUint16(10, 1, true);
  eocd.setUint32(12, cd.byteLength, true);
  eocd.setUint32(16, 0, true);
  const out = new Uint8Array(cd.byteLength + 22);
  out.set(new Uint8Array(cd.buffer), 0);
  out.set(new Uint8Array(eocd.buffer), cd.byteLength);
  return out.buffer;
}

describe('declaredZipSize', () => {
  it('reads the declared size', () => expect(declaredZipSize(zipWith(5000))).toBe(5000));
  it('returns null for non-zip data', () => {
    expect(declaredZipSize(new TextEncoder().encode('not a zip file at all, just text').buffer as ArrayBuffer)).toBeNull();
    expect(declaredZipSize(new ArrayBuffer(3))).toBeNull();
  });
});
