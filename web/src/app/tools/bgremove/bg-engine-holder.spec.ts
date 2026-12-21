import { describe, expect, it } from 'vitest';
import { EngineHolder } from './bg-engine-holder';

const fake = () => ({ disposed: 0, async dispose() { this.disposed++; } });

describe('EngineHolder', () => {
  it('reuses the engine for the same model and releases it when the model changes', async () => {
    const h = new EngineHolder<ReturnType<typeof fake>>();
    let created = 0;
    const make = async () => { created++; return fake(); };
    const a = await h.get({ sha256: 'a' }, make);
    expect(await h.get({ sha256: 'a' }, make)).toBe(a);
    expect(created).toBe(1);
    const b = await h.get({ sha256: 'b' }, make);
    expect(a.disposed).toBe(1);
    expect(b).not.toBe(a);
  });
  it('disposes the engine on reset (a failed run) and loads again afterwards', async () => {
    const h = new EngineHolder<ReturnType<typeof fake>>();
    const a = await h.get({ sha256: 'a' }, async () => fake());
    await h.reset();
    expect(a.disposed).toBe(1);
    expect(h.current).toBeNull();
    await h.reset();
    expect(a.disposed).toBe(1);
    expect(await h.get({ sha256: 'a' }, async () => fake())).not.toBe(a);
  });
  it('survives an engine whose dispose throws', async () => {
    const h = new EngineHolder<{ dispose(): Promise<void> }>();
    await h.get({ sha256: 'a' }, async () => ({ dispose: () => Promise.reject(new Error('x')) }));
    await expect(h.reset()).resolves.toBeUndefined();
  });
});
