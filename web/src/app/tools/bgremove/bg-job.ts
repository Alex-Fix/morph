import { BgModel } from './bg-model';

/** Work for the worker. The pixels are the picture scaled to the model's size; nothing here is sent to a server. */
export interface BgJob {
  model: BgModel;
  /** The model file (checked against its sha256 by the page before it gets here). */
  modelBytes: Uint8Array;
  /** model.size x model.size RGBA pixels. */
  rgba: Uint8ClampedArray;
  /** Same-origin addresses of the engine's loader and WebAssembly files. */
  ortMjs: string;
  ortWasm: string;
}

export type BgStage = 'loading' | 'running';
export interface BgResult { mask: Uint8Array; size: number; ms: number }
export type BgEvent = { type: 'stage'; stage: BgStage };
