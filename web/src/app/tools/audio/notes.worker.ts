/// <reference lib="webworker" />
import * as ort from 'onnxruntime-web/wasm';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { serveTool } from '../../core/tool-runner/worker-host';
import { NotesOrt, NotesSession, loadNotesSession, trackPitch } from './notes-engine';
import { NotesEvent, NotesJob, NotesResult } from './notes-job';
import { NOTES_MODEL, getModel, looksLikeMemory, notesFailure, readFile } from './notes-model';
import { segmentNotes } from './notes-segment';

let session: NotesSession | null = null;

/** Gets the runtime (/ort/<version>/, kept by the service worker) and the model, both from this site, and starts the model. */
async function load(job: NotesJob, post: (e: NotesEvent) => void): Promise<NotesSession> {
  const total = job.ortWasmBytes + NOTES_MODEL.bytes;
  let runtime = 0;
  let model = 0;
  const report = () => post({ type: 'bytes', done: Math.min(total, runtime + model), total });
  const bytes = await getModel(job.cacheName, (n) => { model = n; report(); });
  const wasm = ort.env.wasm;
  const origin = self.location.origin;
  wasm.wasmBinary = await readFile(new URL(job.ortWasm, origin).href, (n) => { runtime = n; report(); });
  wasm.wasmPaths = { mjs: new URL(job.ortMjs, origin).href, wasm: new URL(job.ortWasm, origin).href };
  wasm.numThreads = 1; // no SharedArrayBuffer without cross-origin isolation
  wasm.proxy = false;
  const made = await loadNotesSession(ort as unknown as NotesOrt, bytes);
  wasm.wasmBinary = undefined; // the runtime is running; its file need not stay in memory
  return made;
}

serveTool<NotesJob, NotesResult>(async (job, progress, emit) => {
  const post = (e: NotesEvent) => emit(e);
  try {
    if (!session) { post({ type: 'stage', stage: 'loading' }); session = await load(job, post); }
    post({ type: 'stage', stage: 'running' });
    const track = await trackPitch(ort as unknown as NotesOrt, session, job.samples, (f) => progress(f * 0.95));
    return { notes: segmentNotes(track) };
  } catch (e) {
    throw e instanceof ToolError ? e : notesFailure(looksLikeMemory(e) ? 'oom' : 'engine');
  }
});
