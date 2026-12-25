// The fast note creation must give the same notes as Spotify's code.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as ort from 'onnxruntime-web/wasm';
import { melody, chords, render } from './synth.js';
import { RATE, basicPitch } from './detect.js';

const root = new URL('..', import.meta.url), post = createRequire(root)('./vendor/bpjs/package/cjs/toMidi.js');
ort.env.wasm.numThreads = 1;
const bp = await ort.InferenceSession.create(readFileSync(new URL('vendor/bp/nmp.onnx', root)));
const key = (n) => n.map((x) => `${x.midi}@${x.start.toFixed(4)}-${x.end.toFixed(4)}`).join();
for (const [name, ref, timbre, o] of [['chords', chords(1, 3), 'piano', {}], ['noisy voice', melody(2), 'voice', { snr: 10 }], ['reverb', melody(3), 'voice', { reverb: 0.8 }], ['saw chords', chords(2, 4), 'saw', {}]]) {
  const x = render(ref, RATE.bp, timbre, o);
  const a = await basicPitch(ort, bp, x, post), b = await basicPitch(ort, bp, x, post, { fast: true });
  console.log(name.padEnd(12), 'notes', a.length, b.length, key(a) === key(b) ? 'identical' : 'DIFFERENT', 'post ms', a.postMs.toFixed(0), b.postMs.toFixed(0));
}
