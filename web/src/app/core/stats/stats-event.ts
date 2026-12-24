/**
 * The only data Morph ever sends. Mirrors the server allowlist.
 * Must never hold a file name, path or content.
 */
export interface StatsEvent {
  eventId: string;
  installId: string;
  occurredAt: string;
  tool: string;
  converter: string;
  inputExt: string;
  outputExt?: string;
  sizeBytes: number;
  status: 'ok' | 'error';
  errorType?: string;
  errorMessage?: string;
  appVersion: string;
  timeZone?: string;
  locale?: string;
}

export interface UsageReport {
  tool: string;
  converter: string;
  /** From a file name only through `extensionOf` or `imageExtensionOf`; anything not listed in known-ext.ts is sent as 'other'. */
  inputExt: string;
  outputExt?: string;
  sizeBytes: number;
  error?: unknown;
}
