import { beforeAll, describe, expect, it } from 'vitest';
import { BgEngine, OrtLike } from './bg-engine';
import { BG_MODEL } from './bg-model';

// A tiny ONNX model written by hand (no file in the repository): input [1,3,320,320] -> ReduceMean over the channels -> output [1,1,320,320].
// It stands in for the real model so the engine, the worker's call into onnxruntime-web and the mask maths run together under Node.
const varint = (n: number): number[] => { const o: number[] = []; while (n > 127) { o.push((n & 127) | 128); n = Math.floor(n / 128); } o.push(n); return o; };
const field = (no: number, wire: number) => varint((no << 3) | wire);
const str = (no: number, s: string): number[] => { const b = Array.from(new TextEncoder().encode(s)); return [...field(no, 2), ...varint(b.length), ...b]; };
const msg = (no: number, body: number[]): number[] => [...field(no, 2), ...varint(body.length), ...body];
const int = (no: number, v: number): number[] => [...field(no, 0), ...varint(v)];
const valueInfo = (name: string, dims: number[]): number[] => [
  ...str(1, name),
  ...msg(2, msg(1, [...int(1, 1), ...msg(2, dims.flatMap((d) => msg(1, int(1, d))))])),
];
function tinyModel(): Uint8Array {
  const node = [...str(1, 'input.1'), ...str(2, 'out'), ...str(3, 'mean'), ...str(4, 'ReduceMean'), ...msg(5, [...str(1, 'axes'), ...int(20, 7), ...int(8, 1)]), ...msg(5, [...str(1, 'keepdims'), ...int(20, 2), ...int(3, 1)])];
  const graph = [...msg(1, node), ...str(2, 'g'), ...msg(11, valueInfo('input.1', [1, 3, 320, 320])), ...msg(12, valueInfo('out', [1, 1, 320, 320]))];
  return Uint8Array.from([...int(1, 8), ...msg(8, int(2, 13)), ...msg(7, graph)]);
}

let ort: (OrtLike & { env: { wasm: Record<string, unknown> } }) | null = null;
let skipReason = '';
beforeAll(async () => {
  try {
    const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
    const dist = `${cwd}/node_modules/onnxruntime-web/dist/`;
    ort = (await import(/* @vite-ignore */ `file://${dist}ort.wasm.mjs`)) as typeof ort;
    ort!.env.wasm['numThreads'] = 1;
    ort!.env.wasm['wasmPaths'] = dist;
  } catch (e) {
    skipReason = String(e);
  }
});

describe('BgEngine with a synthetic model', () => {
  it('turns a picture into a mask: dark side removed, bright side kept', async () => {
    if (!ort) throw new Error(`onnxruntime-web is not available here: ${skipReason}`);
    const engine = await BgEngine.load(ort, tinyModel(), BG_MODEL);
    const size = BG_MODEL.size;
    const rgba = new Uint8ClampedArray(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) rgba.set(x < size / 2 ? [0, 0, 0, 255] : [255, 255, 255, 255], (y * size + x) * 4);
    const mask = await engine.segment(rgba);
    expect(mask).toHaveLength(size * size);
    expect(mask[10 * size + 5]).toBe(0);
    expect(mask[10 * size + size - 5]).toBe(255);
    await engine.dispose();
  });
});
