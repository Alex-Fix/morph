/** A radix-2 FFT of `n` points (a power of two): the returned function transforms `re` and `im` in place. */
export function fft(n: number): (re: Float32Array, im: Float32Array) => void {
  const cos = new Float32Array(n / 2);
  const sin = new Float32Array(n / 2);
  const rev = new Uint32Array(n);
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / n); sin[i] = -Math.sin((2 * Math.PI * i) / n); }
  for (let i = 1; i < n; i++) rev[i] = (rev[i >> 1] >> 1) | (i & 1 ? n >> 1 : 0);
  return (re, im) => {
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const half = len >> 1;
      const step = n / len;
      for (let i = 0; i < n; i += len) for (let j = 0; j < half; j++) {
        const a = i + j;
        const b = a + half;
        const c = cos[j * step];
        const s = sin[j * step];
        const tr = re[b] * c - im[b] * s;
        const ti = re[b] * s + im[b] * c;
        re[b] = re[a] - tr; im[b] = im[a] - ti;
        re[a] += tr; im[a] += ti;
      }
    }
  };
}

/** The non-zero part of every mel filter in a table of `bins` rows and `mels` columns. */
export function melBands(table: Float32Array, bins: number, mels: number): { from: number; weights: Float32Array }[] {
  return Array.from({ length: mels }, (_, m) => {
    let from = -1;
    let to = -1;
    for (let k = 0; k < bins; k++) if (table[k * mels + m] !== 0) { if (from < 0) from = k; to = k; }
    return { from: Math.max(0, from), weights: from < 0 ? new Float32Array(0) : Float32Array.from({ length: to - from + 1 }, (_, i) => table[(from + i) * mels + m]) };
  });
}
