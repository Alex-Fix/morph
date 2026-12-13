/**
 * Total uncompressed size declared by a ZIP file's central directory, or null when it can't be read.
 * Used to refuse "zip bombs" before anything is inflated.
 */
export function declaredZipSize(buf: ArrayBuffer): number | null {
  const v = new DataView(buf);
  const min = Math.max(0, buf.byteLength - 22 - 65535);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= min; i--) {
    if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return null;
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  let total = 0;
  for (let n = 0; n < count; n++) {
    if (p + 46 > buf.byteLength || v.getUint32(p, true) !== 0x02014b50) return null;
    total += v.getUint32(p + 24, true);
    p += 46 + v.getUint16(p + 28, true) + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return total;
}
