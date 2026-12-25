import { ToolAbortedError, ToolError } from '../tool-runner/tool-runner';
import { OCR_PATH, ocrLangUrl } from './ocr-assets';

export interface OcrPage { text: string; pdf: Uint8Array<ArrayBuffer> | null }

export interface OcrEngine {
  /**
   * Reads one page picture. With `pdf` it also returns a one-page PDF that shows the picture with the recognised text behind it.
   * Rejects with ToolAbortedError as soon as `signal` aborts, even if the engine itself never answers.
   */
  recognize(image: Blob, signal?: AbortSignal, pdf?: boolean): Promise<OcrPage>;
  /** Stops the worker. Safe to call more than once. */
  terminate(): Promise<void>;
}

/** Starting the engine (library, wasm and one language file) is given this long before it counts as failed. */
export const START_TIMEOUT_MS = 120_000;

/** Settles like `work`, but rejects with ToolAbortedError the moment `signal` aborts. */
export function abortable<T>(work: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return work;
  return new Promise<T>((resolve, reject) => {
    if (signal.aborted) { reject(new ToolAbortedError()); return; }
    const onAbort = () => reject(new ToolAbortedError());
    signal.addEventListener('abort', onAbort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

const START_FAILED = 'Could not start the text recognition. Check the connection and try again.';
const NOT_INSTALLED = 'The OCR language data is not installed on this server.';

/**
 * Checks that the language file is really served. A host that answers every unknown address with the home page would
 * otherwise make the engine fail with an unclear error. A network failure is not treated as "missing": the engine may still
 * have the file saved from an earlier run and work offline.
 */
export async function checkLanguageData(code: string, fetcher: typeof fetch = fetch): Promise<void> {
  let res: Response;
  try {
    res = await fetcher(ocrLangUrl(code), { method: 'HEAD', credentials: 'omit' });
  } catch {
    return;
  }
  const type = res.headers.get('content-type') ?? '';
  if (!res.ok || type.startsWith('text/html')) throw new ToolError(NOT_INSTALLED, 'ocr_not_installed');
}

/**
 * Starts the OCR engine for one language. The library is loaded only now, and the worker is ours (same origin), never a blob or a CDN.
 * tesseract.js never settles some failures (a corrupt language file, for instance) and cannot cancel a running job, so every wait
 * here is raced against the abort signal and a timeout, and a worker that turns up late is terminated.
 */
export async function createOcrEngine(code: string, signal?: AbortSignal, timeoutMs = START_TIMEOUT_MS): Promise<OcrEngine> {
  if (signal?.aborted) throw new ToolAbortedError();
  await abortable(checkLanguageData(code), signal);
  // The library is CommonJS: depending on the bundler its functions sit on the module or on its default export.
  const mod = await abortable(import('tesseract.js'), signal);
  const createWorker = mod.createWorker ?? (mod as unknown as { default: typeof mod }).default.createWorker;
  let failed: (e: Error) => void = () => undefined;
  const failure = new Promise<never>((_, reject) => { failed = reject; });
  failure.catch(() => undefined);
  const starting = createWorker(code, 1, {
    workerPath: `${OCR_PATH}/worker-2/worker.min.js`,
    corePath: OCR_PATH,
    langPath: ocrLangUrl(code).replace(/\/[^/]+$/, ''),
    workerBlobURL: false,
    gzip: true,
    logger: () => undefined,
    errorHandler: () => failed(new ToolError(START_FAILED, 'ocr_start')),
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new ToolError(START_FAILED, 'ocr_start')), timeoutMs); });
  timeout.catch(() => undefined);
  let worker: Awaited<typeof starting>;
  try {
    worker = await abortable(Promise.race([starting, failure, timeout]), signal);
  } catch (e) {
    // Whatever the worker does later, it must not stay alive.
    starting.then((w) => w.terminate(), () => undefined).catch(() => undefined);
    throw e instanceof ToolAbortedError || e instanceof ToolError ? e : new ToolError(START_FAILED, 'ocr_start');
  } finally {
    clearTimeout(timer);
  }
  let ended = false;
  return {
    async recognize(image, s, pdf = false) {
      const { data } = await abortable(worker.recognize(image, pdf ? { pdfTitle: 'Scanned document' } : {}, pdf ? { text: true, pdf: true } : { text: true }), s);
      return { text: data.text, pdf: pdf && data.pdf ? new Uint8Array(data.pdf) : null };
    },
    async terminate() {
      if (ended) return;
      ended = true;
      await worker.terminate().catch(() => undefined);
    },
  };
}
