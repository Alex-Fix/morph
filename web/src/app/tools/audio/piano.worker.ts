/// <reference lib="webworker" />
import * as ort from 'onnxruntime-web/wasm';
import { serveTool } from '../../core/tool-runner/worker-host';
import { NotesEvent } from './notes-job';
import { getModelFile, readFile, toNotesFailure } from './notes-model';
import { halve, trackBeats } from './piano-beats';
import { PianoOrt, loadBeats, loadTranskun, toFloats } from './piano-engine';
import { PianoJob, PianoResult } from './piano-job';
import { PIANO_BYTES, PIANO_FILES, PIANO_URLS, PianoFile } from './piano-model';
import { createFeatures, transcribe } from './piano-transkun';
import { downmixToMono } from './stt-audio';

/** The part of the progress that finding the beats takes. */
const BEATS_SHARE = 0.03;

/** Everything is downloaded (or read from this browser) before the work starts, so that it can go offline then. */
async function files(job: PianoJob, post: (e: NotesEvent) => void): Promise<Record<PianoFile, Uint8Array<ArrayBuffer>>> {
  const total = job.ortWasmBytes + PIANO_BYTES;
  const done = new Map<string, number>();
  const count = (name: string) => (n: number) => { done.set(name, n); post({ type: 'bytes', done: Math.min(total, [...done.values()].reduce((a, b) => a + b, 0)), total }); };
  const wasm = ort.env.wasm;
  const origin = self.location.origin;
  wasm.wasmBinary = await readFile(new URL(job.ortWasm, origin).href, count('runtime'));
  wasm.wasmPaths = { mjs: new URL(job.ortMjs, origin).href, wasm: new URL(job.ortWasm, origin).href };
  wasm.numThreads = job.threads;
  wasm.proxy = false;
  const out = {} as Record<PianoFile, Uint8Array<ArrayBuffer>>;
  for (const name of Object.keys(PIANO_FILES) as PianoFile[]) out[name] = await getModelFile(PIANO_FILES[name], job.cacheName, PIANO_URLS, count(name));
  return out;
}

// One job per worker: the page ends it afterwards, which is the only way to give the memory of WebAssembly back.
serveTool<PianoJob, PianoResult>(async (job, progress, emit) => {
  const post = (e: NotesEvent) => emit(e);
  try {
    post({ type: 'stage', stage: 'loading' });
    const file = await files(job, post);
    const runtime = ort as unknown as PianoOrt;
    // Beats first: its small model is gone before the large one needs the memory.
    const beats = await loadBeats(runtime, file.beats);
    ort.env.wasm.wasmBinary = undefined;
    post({ type: 'stage', stage: 'running' });
    const curves = await trackBeats(halve(downmixToMono(job.channels)), toFloats(file.beatsMel), beats.run, (f) => progress(f * BEATS_SHARE));
    await beats.release();
    const model = await loadTranskun(runtime, async (name) => file[name]);
    const features = createFeatures(toFloats(file.mel), toFloats(file.windows));
    const { notes, pedals } = await transcribe(job.channels, features, model, (f) => progress(BEATS_SHARE + f * (1 - BEATS_SHARE)));
    return { notes, pedals, curves };
  } catch (e) {
    throw toNotesFailure(e);
  }
});
