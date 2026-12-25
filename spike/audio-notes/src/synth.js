// Synthetic test audio with exact ground truth. Deterministic (seeded). Synthetic audio flatters every detector.
export const mulberry = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const hz = (m) => 440 * 2 ** ((m - 69) / 12);

export function melody(seed, { lo = 55, hi = 79, seconds = 20, legato = false } = {}) {
  const r = mulberry(seed), notes = [];
  let t = 0.3, prev = Math.round(lo + (hi - lo) * r());
  while (t < seconds - 1) {
    const dur = [0.2, 0.25, 0.4, 0.5, 0.8][Math.floor(r() * 5)];
    let midi = prev;
    if (r() > 0.12) midi = Math.min(hi, Math.max(lo, prev + [-7, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 7][Math.floor(r() * 12)]));
    const gap = legato ? 0 : r() < 0.15 ? 0.25 : 0.04;
    notes.push({ start: t, end: t + dur, midi });
    prev = midi; t += dur + gap;
  }
  return notes;
}

export function chords(seed, size, { seconds = 20 } = {}) {
  const r = mulberry(seed), notes = [];
  const shapes = [[0, 4, 7, 12], [0, 3, 7, 10], [0, 5, 9, 12], [0, 4, 7, 11]];
  for (let t = 0.3; t < seconds - 1.5; ) {
    const dur = [0.5, 0.8, 1.2][Math.floor(r() * 3)], root = 45 + Math.floor(r() * 24), shape = shapes[Math.floor(r() * 4)];
    for (let i = 0; i < size; i++) notes.push({ start: t, end: t + dur, midi: root + shape[i] });
    t += dur + 0.08;
  }
  return notes;
}

const TIMBRES = {
  sine: { h: [1], a: 0.01, rel: 0.03, decay: 0 },
  saw: { h: Array.from({ length: 12 }, (_, i) => 1 / (i + 1)), a: 0.04, rel: 0.06, decay: 0, vib: 0.25 },
  piano: { h: [1, 0.5, 0.33, 0.2, 0.12, 0.08, 0.05], a: 0.005, rel: 0.08, decay: 2.5, inharm: 0.0003 },
  clarinet: { h: [1, 0.04, 0.5, 0.05, 0.3, 0.04, 0.15], a: 0.03, rel: 0.05, decay: 0 },
  // Sung vowel: weak fundamental against formants, vibrato, a scoop into each note, breath noise.
  voice: { h: Array.from({ length: 20 }, (_, i) => i + 1), formants: [[700, 130, 1], [1220, 150, 0.6], [2600, 200, 0.25]], a: 0.07, rel: 0.09, decay: 0, vib: 0.45, scoop: 1.2, breath: 0.01 },
  weakfund: { h: [0.08, 1, 0.8, 0.5, 0.3], a: 0.01, rel: 0.05, decay: 1 },
};

export function render(notes, rate, timbre = 'sine', { seed = 1, cents = 0, snr = null, reverb = 0, seconds } = {}) {
  const T = TIMBRES[timbre], r = mulberry(seed + 99);
  const len = Math.ceil((seconds ?? Math.max(...notes.map((n) => n.end)) + 0.5) * rate), out = new Float32Array(len);
  for (const n of notes) {
    const f0 = hz(n.midi + cents / 100), i0 = Math.round(n.start * rate), i1 = Math.min(len, Math.round((n.end + T.rel) * rate));
    const amps = T.h.map((v, k) => {
      if (!T.formants) return v;
      const f = f0 * (k + 1);
      return 0.02 / (k + 1) + T.formants.reduce((s, [c, bw, g]) => s + g / (1 + ((f - c) / bw) ** 2), 0) / Math.sqrt(k + 1);
    });
    const norm = amps.reduce((s, v) => s + v, 0);
    const phases = amps.map(() => r() * 2 * Math.PI), vibPhase = r() * 6.28;
    let ph = 0;
    for (let i = i0; i < i1; i++) {
      const t = (i - i0) / rate, dur = n.end - n.start;
      let semis = 0;
      if (T.vib && t > 0.12) semis += T.vib * Math.sin(2 * Math.PI * 5.5 * t + vibPhase) * Math.min(1, (t - 0.12) / 0.15);
      if (T.scoop && t < 0.09) semis -= T.scoop * (1 - t / 0.09);
      ph += (2 * Math.PI * f0 * 2 ** (semis / 12)) / rate;
      let env = Math.min(1, t / T.a) * Math.exp(-T.decay * t);
      if (t > dur) env *= Math.max(0, 1 - (t - dur) / T.rel);
      let s = 0;
      for (let k = 0; k < amps.length; k++) {
        const stretch = T.inharm ? Math.sqrt(1 + T.inharm * (k + 1) ** 2) : 1;
        if (f0 * (k + 1) * stretch < rate / 2) s += amps[k] * Math.sin(ph * (k + 1) * stretch + phases[k]);
      }
      out[i] += (env * (s / norm) + (T.breath ? T.breath * env * (r() * 2 - 1) : 0)) * 0.5;
    }
  }
  if (reverb) for (const [d, g] of [[0.031, 0.7], [0.047, 0.65], [0.071, 0.6]]) {
    const k = Math.round(d * rate);
    for (let i = k; i < len; i++) out[i] += out[i - k] * g * reverb;
  }
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i < len; i++) out[i] *= 0.7 / peak;
  if (snr !== null) {
    let p = 0; for (const v of out) p += v * v;
    const amp = Math.sqrt(p / len / 10 ** (snr / 10)) * Math.sqrt(3);
    for (let i = 0; i < len; i++) out[i] += amp * (r() * 2 - 1);
  }
  return out;
}
