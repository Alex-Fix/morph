import { BgError, BgModel } from './bg-model';
import { normalizeMask, rgbaToTensor } from './bg-tensor';

/** The small part of onnxruntime-web that the engine uses, so a test can hand in the Node build. */
export interface OrtTensorLike { dims: readonly number[]; data: ArrayLike<number> }
export interface OrtSessionLike {
  inputNames: readonly string[];
  outputNames: readonly string[];
  run(feeds: Record<string, unknown>): Promise<Record<string, OrtTensorLike>>;
  release?(): Promise<void>;
}
export interface OrtLike {
  InferenceSession: { create(model: Uint8Array, options: Record<string, unknown>): Promise<OrtSessionLike> };
  Tensor: new (type: 'float32', data: Float32Array, dims: number[]) => unknown;
}

/** One loaded model. Runs on the CPU with WebAssembly (single thread: the page is not cross-origin isolated). */
export class BgEngine {
  private constructor(private readonly ort: OrtLike, private readonly session: OrtSessionLike, readonly model: BgModel) {}

  static async load(ort: OrtLike, bytes: Uint8Array, model: BgModel): Promise<BgEngine> {
    const session = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    if (session.inputNames.length < 1 || session.outputNames.length < 1) throw new BgError('engine');
    return new BgEngine(ort, session, model);
  }

  /** RGBA of model.size x model.size pixels in, 8-bit mask of the same size out (255 = keep). */
  async segment(rgba: ArrayLike<number>): Promise<Uint8Array> {
    const { size, mean, std } = this.model;
    const input = rgbaToTensor(rgba, size, mean, std);
    const feeds = { [this.session.inputNames[0]]: new this.ort.Tensor('float32', input, [1, 3, size, size]) };
    const out = await this.session.run(feeds);
    // U-2-Net lists the fused map first (the others are the side outputs of its stages).
    const map = out[this.session.outputNames[0]];
    if (!map || map.data.length !== size * size) throw new BgError('engine');
    return normalizeMask(map.data, size * size);
  }

  async dispose(): Promise<void> {
    await this.session.release?.().catch(() => undefined);
  }
}
