// Accuracy benchmark in Node (onnxruntime-web, WebAssembly, 1 thread). Usage: node src/bench.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as ort from 'onnxruntime-web/wasm';
import { melody, chords, render, mulberry } from './synth.js';
import { RATE, track, segmentSimple, segmentDp, swiftTrack, basicPitch } from './detect.js';
import { f1 } from './metrics.js';
import { guessTempo } from './export.js';

const root = new URL('..', import.meta.url);
const post = createRequire(root)('./vendor/bpjs/package/cjs/toMidi.js');
ort.env.wasm.numThreads = 1;
const load = (p) => ort.InferenceSession.create(readFileSync(new URL(p, root)));
const sw = await load('vendor/swift/model.onnx'), bp = await load('vendor/bp/nmp.onnx');

const DETECTORS = {
  'yin+simple': ['classic', async (x) => segmentSimple(track(x, 'yin'))],
  'yin+dp': ['classic', async (x) => segmentDp(track(x, 'yin'))],
  'mpm+simple': ['classic', async (x) => segmentSimple(track(x, 'mpm'))],
  'mpm+dp': ['classic', async (x) => segmentDp(track(x, 'mpm'))],
  'swiftf0+dp': ['swift', async (x) => segmentDp(await swiftTrack(ort, sw, x))],
  'basicpitch': ['bp', async (x) => basicPitch(ort, bp, x, post)],
};

const mono = (name, timbre, o = {}, range = {}) => ({ group: 'mono', name, notes: [1, 2, 3].map((s) => melody(s, range)), timbre, o });
const CASES = [
  mono('sine', 'sine'), mono('saw+vibrato', 'saw'), mono('piano', 'piano'), mono('clarinet', 'clarinet'), mono('voice', 'voice'), mono('weak fundamental', 'weakfund'),
  mono('piano legato', 'piano', {}, { legato: true }), mono('voice legato', 'voice', {}, { legato: true }),
  mono('bass (saw, E1-C3)', 'saw', {}, { lo: 28, hi: 48 }), mono('high (clarinet, C5-C7)', 'clarinet', {}, { lo: 72, hi: 96 }),
  mono('piano 35 cents sharp', 'piano', { cents: 35 }),
  mono('piano SNR 20 dB', 'piano', { snr: 20 }), mono('piano SNR 10 dB', 'piano', { snr: 10 }), mono('piano SNR 0 dB', 'piano', { snr: 0 }),
  mono('voice SNR 10 dB', 'voice', { snr: 10 }), mono('voice reverb', 'voice', { reverb: 0.8 }),
  ...[2, 3, 4].map((k) => ({ group: 'poly', name: `piano chords of ${k}`, notes: [1, 2, 3].map((s) => chords(s, k)), timbre: 'piano', o: {} })),
  { group: 'poly', name: 'saw chords of 3', notes: [1, 2, 3].map((s) => chords(s, 3)), timbre: 'saw', o: {} },
  { group: 'poly', name: 'piano chords of 3, SNR 10 dB', notes: [1, 2, 3].map((s) => chords(s, 3)), timbre: 'piano', o: { snr: 10 } },
];

const rows = [];
for (const c of CASES) {
  const row = { group: c.group, case: c.name };
  for (const [name, [kind, run]] of Object.entries(DETECTORS)) {
    const sum = { f: 0, f100: 0, off: 0 };
    for (const [i, ref] of c.notes.entries()) {
      const est = await run(render(ref, RATE[kind], c.timbre, { ...c.o, seed: i + 1 }));
      sum.f += f1(ref, est).f / 3;
      sum.f100 += f1(ref, est, { tol: 0.1 }).f / 3;
      sum.off += f1(ref, est, { offsets: true }).f / 3;
    }
    row[name] = sum;
  }
  rows.push(row);
  console.log(c.name.padEnd(30), Object.entries(DETECTORS).map(([n]) => `${n} ${(row[n].f * 100).toFixed(0)}/${(row[n].f100 * 100).toFixed(0)}/${(row[n].off * 100).toFixed(0)}`).join('  '));
}
for (const g of ['mono', 'poly']) {
  const set = rows.filter((r) => r.group === g);
  console.log(`MEAN ${g}`, Object.keys(DETECTORS).map((n) => `${n} ${['f', 'f100', 'off'].map((k) => (set.reduce((s, r) => s + r[n][k], 0) / set.length * 100).toFixed(0)).join('/')}`).join('  '));
}

// How often the tempo guess finds the real tempo (the basis of note values on a staff), from perfect and jittered onsets.
for (const jitter of [0, 0.02, 0.04]) {
  let exact = 0, double = 0;
  const r = mulberry(5), N = 100;
  for (let i = 0; i < N; i++) {
    const bpm = 70 + Math.floor(r() * 90), notes = [];
    for (let t = 0, k = 0; k < 40; k++) { notes.push({ start: t + (r() - 0.5) * 2 * jitter, end: 0, midi: 60 }); t += (60 / bpm) * [0.5, 1, 1, 2][Math.floor(r() * 4)]; }
    const g = guessTempo(notes), near = (a) => Math.abs(g - a) / a < 0.03;
    if (near(bpm)) exact++; else if (near(bpm * 2) || near(bpm / 2)) double++;
  }
  console.log(`tempo guess, jitter ${jitter * 1000} ms: exact ${exact}%, half or double ${double}%, wrong ${100 - exact - double}%`);
}
mkdirSync(new URL('out/', root), { recursive: true });
writeFileSync(new URL('out/accuracy.json', root), JSON.stringify(rows, null, 1));
