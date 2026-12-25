import { BEAT_FRAMES, BEAT_MELS, BeatModel } from './piano-beats';
import { PianoFile } from './piano-model';
import { CONTEXT, FRAMES, MELS, TranskunModel, WINDOWS } from './piano-transkun';

/** The small part of onnxruntime-web that is used, so a test can hand in the Node build or a fake. */
export interface PianoOrt {
  InferenceSession: { create(model: Uint8Array, options: Record<string, unknown>): Promise<PianoSession> };
  Tensor: new (type: 'float32', data: Float32Array, dims: number[]) => unknown;
}
export interface PianoSession { run(feeds: Record<string, unknown>): Promise<Record<string, { data: unknown }>>; release?(): Promise<void> }

const start = (ort: PianoOrt, model: Uint8Array) => ort.InferenceSession.create(model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
export const toFloats = (bytes: Uint8Array): Float32Array => new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);

export async function loadTranskun(ort: PianoOrt, read: (file: PianoFile) => Promise<Uint8Array>): Promise<TranskunModel & { release(): Promise<void> }> {
  const main = await start(ort, await read('main'));
  const heads = await start(ort, await read('heads'));
  return {
    run: async (features) => {
      const r = await main.run({ features: new ort.Tensor('float32', features, [1, FRAMES, MELS, WINDOWS]) });
      return { scores: r['S'].data as Float32Array, context: r['ctx'].data as Float32Array };
    },
    heads: async (rows, n) => {
      const r = await heads.run({ attr: new ort.Tensor('float32', rows, [n, 3 * CONTEXT]) });
      return { velocity: r['vel'].data as Float32Array, times: r['of'].data as Float32Array };
    },
    release: async () => { await main.release?.(); await heads.release?.(); },
  };
}

export async function loadBeats(ort: PianoOrt, model: Uint8Array): Promise<{ run: BeatModel; release(): Promise<void> }> {
  const session = await start(ort, model);
  return {
    run: async (picture) => {
      const r = await session.run({ spect: new ort.Tensor('float32', picture, [1, BEAT_FRAMES, BEAT_MELS]) });
      return { beat: r['beat'].data as Float32Array, downbeat: r['downbeat'].data as Float32Array };
    },
    release: async () => { await session.release?.(); },
  };
}
