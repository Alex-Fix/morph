/// <reference lib="webworker" />
import { ToolError } from '../../core/tool-runner/tool-runner';
import { serveTool } from '../../core/tool-runner/worker-host';
import { WHISPER_RATE, expectedChunks } from './stt-audio';
import { classifyWorkerError } from './stt-errors';
import { RawChunk, stripSpecialTokens } from './stt-format';
import { ProgressTracker, passAdvance, shownFraction } from './stt-progress';
import { SttEvent, SttJob, SttResult } from './stt-protocol';

interface TensorLike { data: ArrayLike<number> }
interface Model {
  (inputs: Record<string, unknown>): Promise<{ logits: TensorLike }>;
  generation_config?: { decoder_start_token_id?: number; lang_to_id?: Record<string, number>; no_timestamps_token_id?: number; eos_token_id?: number | number[] };
}
type Transcriber = ((audio: Float32Array, options: Record<string, unknown>) => Promise<{ text: string; chunks?: RawChunk[] }>) & {
  tokenizer: { decode(ids: bigint[], o: object): string };
  processor: (audio: Float32Array) => Promise<{ input_features: unknown }>;
  model: Model;
};
interface Loaded { folder: string; transcriber: Transcriber; Tensor: new (type: string, data: BigInt64Array, dims: number[]) => unknown }
let loaded: Loaded | null = null;

/**
 * Runs Whisper here, in a worker, on the CPU through WebAssembly. Everything it loads comes from this site: the runtime from
 * /ort/<version>/ and the model from the browser cache that the page filled (or /models/ on this site). Nothing else is reachable.
 */
async function load(job: SttJob): Promise<Loaded> {
  if (loaded?.folder === job.folder) return loaded;
  const { env, pipeline, Tensor } = await import('@huggingface/transformers');
  env.allowRemoteModels = false; // never reach Hugging Face or any other site
  env.allowLocalModels = true;
  env.localModelPath = job.modelsPath;
  env.useBrowserCache = true;
  env.cacheKey = job.cacheName;
  env.useWasmCache = false; // the runtime comes straight from our folder; the service worker caches it
  const wasm = env.backends.onnx.wasm!;
  const origin = self.location.origin;
  wasm.wasmPaths = { mjs: new URL(job.ortMjs, origin).href, wasm: new URL(job.ortWasm, origin).href };
  wasm.numThreads = 1; // threads would need the address of ORT_THREADS_MJS_URL
  wasm.proxy = false;
  const transcriber = (await pipeline('automatic-speech-recognition', job.folder, { dtype: 'q8', device: 'wasm' })) as unknown as Transcriber;
  loaded = { folder: job.folder, transcriber, Tensor: Tensor as unknown as Loaded['Tensor'] };
  return loaded;
}

/**
 * The library does not detect the language by itself (it assumes English), so this asks the model: one decoding step with only the
 * start token, then the most likely language token among the model's languages. Looks at the first 30 seconds.
 */
async function detectLanguage(l: Loaded, samples: Float32Array): Promise<string | null> {
  const { transcriber, Tensor } = l;
  const cfg = transcriber.model.generation_config;
  const start = cfg?.decoder_start_token_id;
  const ids = cfg?.lang_to_id;
  if (start === undefined || !ids) return null;
  const { input_features } = await transcriber.processor(samples.subarray(0, 30 * WHISPER_RATE));
  const out = await transcriber.model({ input_features, decoder_input_ids: new Tensor('int64', BigInt64Array.from([BigInt(start)]), [1, 1]) });
  let best: string | null = null;
  let bestScore = -Infinity;
  for (const [token, id] of Object.entries(ids)) {
    const score = out.logits.data[id];
    const code = /^<\|([a-z]{2,3})\|>$/.exec(token)?.[1];
    if (code && score > bestScore) { best = code; bestScore = score; }
  }
  return best;
}

serveTool<SttJob, SttResult>(async (job, progress, emit) => {
  const post = (e: SttEvent) => emit(e);
  const seconds = job.samples.length / WHISPER_RATE;
  const total = expectedChunks(seconds);
  try {
    post({ type: 'stage', stage: 'loading', total, seconds });
    const l = await load(job);
    const transcriber = l.transcriber;
    post({ type: 'stage', stage: 'running', total, seconds });
    let language = job.language;
    if (!language) {
      language = await detectLanguage(l, job.samples).catch(() => null);
      if (language) post({ type: 'language', code: language });
    }
    const started = performance.now();
    const cfg = transcriber.model.generation_config;
    const tsBegin = (cfg?.no_timestamps_token_id ?? 50363) + 1;
    const eos = Array.isArray(cfg?.eos_token_id) ? cfg.eos_token_id[0] : (cfg?.eos_token_id ?? null);
    const tracker = new ProgressTracker(seconds);
    // The library decodes each 30 s window in one or more passes and calls the streamer for every token. The first put() of a pass
    // carries the prompt; end() closes the pass. Passes are not windows, so the position is followed through the timestamp tokens.
    let ids: bigint[] | null = null;
    let lastText = '';
    const streamer = {
      put(batch: bigint[][]) {
        if (ids === null) { ids = []; return; } // the prompt
        ids.push(...(batch[0] ?? []));
        const text = stripSpecialTokens(transcriber.tokenizer.decode(ids, { skip_special_tokens: true })).replace(/\s+/g, ' ').trim();
        if (text !== lastText) { lastText = text; post({ type: 'partial', chunk: tracker.current, text }); }
      },
      end() {
        tracker.pass(passAdvance((ids ?? []).map(Number), tsBegin, eos));
        ids = null;
        lastText = '';
        post({ type: 'chunk', window: tracker.current, total: tracker.windows, fraction: tracker.fraction, elapsedMs: performance.now() - started });
        progress(shownFraction(tracker.fraction));
      },
    };
    const out = await transcriber(job.samples, {
      chunk_length_s: 30,
      stride_length_s: 5,
      return_timestamps: true,
      task: job.task,
      ...(language ? { language } : {}),
      streamer,
    });
    return { text: out.text ?? '', chunks: (out.chunks ?? []).map((c) => ({ timestamp: [c.timestamp[0], c.timestamp[1]], text: c.text })) };
  } catch (e) {
    throw new ToolError('Speech to text failed.', classifyWorkerError(e));
  }
});
