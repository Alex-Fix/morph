import { vi } from 'vitest';

type Step = [kind: 'set' | 'ramp' | 'target', value: number, time: number];

/** Enough of the Web Audio API to see what is planned. */
export class FakeContext {
  currentTime = 0;
  destination = {};
  tones: { from: number; to: number; hz: number }[] = [];
  /** What is planned for each gain, in the order they were made. */
  gains: Step[][] = [];
  sources: { buffer: unknown; speed: number; from: number; offset: number; to: number }[] = [];
  resume = async () => undefined;
  close = vi.fn(async () => undefined);
  asContext() { return this as unknown as AudioContext; }
  /** With the values that browsers start with. */
  readonly limiter = { threshold: { value: -24 }, knee: { value: 30 }, ratio: { value: 12 }, attack: { value: 0.003 }, connect: (x: unknown) => x };
  createDynamicsCompressor() { return this.limiter; }
  createGain() {
    const steps: Step[] = [];
    this.gains.push(steps);
    const own = {
      gain: { value: 1, setValueAtTime: (v: number, t: number) => { steps.push(['set', v, t]); }, linearRampToValueAtTime: (v: number, t: number) => { steps.push(['ramp', v, t]); }, setTargetAtTime: (v: number, t: number) => { steps.push(['target', v, t]); } },
      connect: (x: unknown) => x, disconnect: vi.fn(),
    };
    this.nodes.push(own);
    return own;
  }
  /** The gains themselves: the first is what the player lets go when it stops. */
  nodes: { disconnect: ReturnType<typeof vi.fn> }[] = [];
  createOscillator() {
    const tone = { from: 0, to: 0, hz: 0 };
    this.tones.push(tone);
    return { type: '', frequency: { set value(v: number) { tone.hz = v; } }, connect: (x: unknown) => x, start: (t: number) => { tone.from = t; }, stop: (t: number) => { tone.to = t; } };
  }
  createBufferSource() {
    const own = { buffer: null as unknown, speed: 1, from: 0, offset: 0, to: Infinity };
    this.sources.push(own);
    return { set buffer(b: unknown) { own.buffer = b; }, playbackRate: { set value(v: number) { own.speed = v; } }, connect: (x: unknown) => x, start: (t: number, offset: number) => { own.from = t; own.offset = offset; }, stop: (t: number) => { own.to = t; } };
  }
}
