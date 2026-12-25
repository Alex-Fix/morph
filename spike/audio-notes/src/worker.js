import * as ort from 'onnxruntime-web/wasm';
import post from '../vendor/bpjs/package/cjs/toMidi.js';
import { melody, chords, render } from './synth.js';
import { RATE, track, segmentSimple, segmentDp, swiftTrack, basicPitch } from './detect.js';

ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = '/ort/';
self.onmessage = async () => {
  const out = {};
  const now = () => performance.now();
  let t = now();
  const sw = await ort.InferenceSession.create('/vendor/swift/model.onnx');
  out.swiftLoadMs = now() - t;
  t = now();
  const bp = await ort.InferenceSession.create('/vendor/bp/nmp.onnx');
  out.bpLoadMs = now() - t;
  const mono = melody(1, { seconds: 60 }), poly = chords(1, 3, { seconds: 60 });
  const time = async (key, fn) => { const s = now(); const r = await fn(); out[key] = { ms: Math.round(now() - s), notes: r.length, postMs: r.postMs && Math.round(r.postMs) }; };
  const a = render(mono, RATE.classic, 'piano', { seconds: 60 }), b = render(mono, RATE.swift, 'piano', { seconds: 60 }), c = render(poly, RATE.bp, 'piano', { seconds: 60 });
  await time('yin_dp', () => segmentDp(track(a, 'yin')));
  await time('mpm_dp', () => segmentDp(track(a, 'mpm')));
  await time('swift_dp', async () => segmentDp(await swiftTrack(ort, sw, b)));
  await time('basicpitch', () => basicPitch(ort, bp, c, post));
  const long = render(chords(2, 3, { seconds: 300 }), RATE.bp, 'piano', { seconds: 300 });
  await time('basicpitch_5min', () => basicPitch(ort, bp, long, post));
  await time('basicpitch_5min_fast', () => basicPitch(ort, bp, long, post, { fast: true }));
  out.wasmHeapNote = 'memory not measured here';
  self.postMessage(out);
};
