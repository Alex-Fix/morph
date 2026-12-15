import type { PdfjsModule } from './pdf-reader';

export interface PdfjsHandle {
  pdfjs: PdfjsModule;
  /** Stops the pdf.js worker. The next load starts a new one. */
  dispose(): void;
}

/**
 * Loads pdf.js on first use (a lazy chunk) and gives it its own bundled worker, so
 * parsing never runs on the UI thread and nothing is fetched from another origin.
 */
export async function loadPdfjs(): Promise<PdfjsHandle> {
  const pdfjs = await import('pdfjs-dist');
  const worker = new Worker(new URL('./pdfjs.worker.ts', import.meta.url), { type: 'module' });
  pdfjs.GlobalWorkerOptions.workerPort = worker;
  return {
    pdfjs,
    dispose: () => {
      worker.terminate();
      if (pdfjs.GlobalWorkerOptions.workerPort === worker) pdfjs.GlobalWorkerOptions.workerPort = null;
    },
  };
}
