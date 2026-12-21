import { BgModel } from './bg-model';

/** What the worker keeps between jobs: one loaded engine per model. Pure, so a test can drive it with a fake engine. */
export interface Disposable { dispose(): Promise<void> }

export class EngineHolder<E extends Disposable> {
  private loaded: { sha256: string; engine: E } | null = null;

  get current(): E | null { return this.loaded?.engine ?? null; }

  /** The engine for this model: the one already loaded, or a new one (the old one is released first). */
  async get(model: Pick<BgModel, 'sha256'>, create: () => Promise<E>): Promise<E> {
    if (this.loaded?.sha256 === model.sha256) return this.loaded.engine;
    await this.reset();
    const engine = await create();
    this.loaded = { sha256: model.sha256, engine };
    return engine;
  }

  /** Releases the engine (its onnxruntime session) and forgets it. Never throws. */
  async reset(): Promise<void> {
    const old = this.loaded;
    this.loaded = null;
    try { await old?.engine.dispose(); } catch { /* nothing more to free */ }
  }
}
