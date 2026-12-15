import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SelectionPlayer } from './selection-player';

class FakeSource {
  buffer: unknown; onended: (() => void) | null = null; started: number[] | null = null; stopped = false;
  connect() {} disconnect() {}
  start(...a: number[]) { this.started = a; }
  stop() { this.stopped = true; }
}

function fakeContext() {
  let release: () => void = () => {};
  const gate = new Promise<void>((r) => { release = () => r(); });
  const sources: FakeSource[] = [];
  const ctx = {
    state: 'suspended', currentTime: 0, destination: {},
    resume: vi.fn(() => gate.then(() => { ctx.state = 'running'; })),
    createBufferSource: () => { const s = new FakeSource(); sources.push(s); return s; },
    close: vi.fn(() => Promise.resolve()),
  };
  return { ctx: ctx as unknown as AudioContext, sources, release: () => release() };
}

describe('SelectionPlayer', () => {
  beforeEach(() => { vi.stubGlobal('requestAnimationFrame', () => 1); vi.stubGlobal('cancelAnimationFrame', () => undefined); });
  afterEach(() => vi.unstubAllGlobals());
  const buffer = { duration: 20 } as AudioBuffer;

  it('plays the selected range', async () => {
    const f = fakeContext();
    const pos: (number | null)[] = [];
    const p = new SelectionPlayer(f.ctx, buffer, (t) => pos.push(t));
    const done = p.play(5, 10);
    f.release();
    await done;
    expect(f.sources).toHaveLength(1);
    expect(f.sources[0].started).toEqual([0, 5, 5]);
    expect(pos.at(-1)).toBe(5);
  });

  it('a second play during resume does not leave an unstoppable source', async () => {
    const f = fakeContext();
    const p = new SelectionPlayer(f.ctx, buffer, () => undefined);
    const first = p.play(1, 3);
    const second = p.play(4, 6);
    f.release();
    await Promise.all([first, second]);
    expect(f.sources).toHaveLength(1);
    expect(f.sources[0].started).toEqual([0, 4, 2]);
    p.stop();
    expect(f.sources[0].stopped).toBe(true);
  });

  it('stop during resume cancels the pending play', async () => {
    const f = fakeContext();
    const pos: (number | null)[] = [];
    const p = new SelectionPlayer(f.ctx, buffer, (t) => pos.push(t));
    const pending = p.play(1, 3);
    p.stop();
    f.release();
    await pending;
    expect(f.sources).toHaveLength(0);
    expect(pos.at(-1)).toBeNull();
  });
});
