/**
 * The only data Morph ever sends. The server allowlist has one more field, `errorMessage`, which only older versions send.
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
  /** A fixed word from error-kind.ts, never the message of the error. */
  errorType?: string;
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
  /** Any error, as it was caught. Only its kind is recorded, and only when error-kind.ts lists it. */
  error?: unknown;
}
