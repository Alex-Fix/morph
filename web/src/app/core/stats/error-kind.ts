import type { StatsEvent } from './stats-event';

/**
 * The only errors statistics may name. The message of an error is never used: JSON.parse, ffmpeg, the PDF and
 * spreadsheet libraries and others quote the file or its name in it, and no filter can tell a surname from a word.
 * A new kind of a `ToolError` (or a similar class) goes here too; error-kind.spec.ts fails when one is missing.
 * The server keeps the same list (`KnownErrorKinds.cs`, a server test compares them): change both.
 */
const TOOL_KINDS = [
  // any tool
  'tool_error', 'unexpected', 'worker_crash', 'engine_crash', 'load_failed', 'timeout', 'memory_limit', 'assets',
  'empty', 'too_big', 'too_large', 'too_long', 'too_many_pages', 'too_nested', 'unsupported', 'corrupt', 'damaged', 'unreadable',
  // images and text recognition
  'canvas_failed', 'canvas_unavailable', 'decode_failed', 'encode_failed', 'encode_unsupported', 'svg_invalid', 'ocr_not_installed', 'ocr_start',
  // models (background remover, speech to text)
  'not-installed', 'interrupted', 'storage', 'memory', 'oom', 'engine', 'image', 'decode', 'failed', 'too-large', 'too-long',
  // audio and video
  'convert_failed', 'copy_failed', 'empty_output', 'exact_failed', 'quick_failed', 'no_video', 'trim_failed', 'trim_outside',
  // PDF and documents
  'pdf_canvas', 'pdf_encrypted', 'pdf_form_big', 'pdf_form_chars', 'pdf_form_invalid', 'pdf_form_save', 'pdf_form_value', 'pdf_input',
  'pdf_invalid', 'pdf_no_form', 'pdf_read', 'pdf_too_big', 'pdf_unsupported', 'pdf_xfa', 'docx_invalid',
  // data, archives and text
  'archive_error', 'sheet_error', 'bad_xml', 'empty_file', 'unclosed_quote', 'format_failed',
  'invalid_base64', 'invalid_json', 'invalid_jwt', 'invalid_url_encoding', 'not_text',
  // SQLite
  'sqlite_error', 'sql_error', 'sql_too_long', 'bad_key', 'bad_name', 'filter_too_long', 'no_db', 'no_result', 'no_table', 'not_editable',
  'not_sqlite', 'open_transaction', 'table_exists', 'csv_columns', 'csv_empty', 'csv_rows', 'csv_too_big',
  // code sandboxes
  'bad_files', 'bad_job', 'input_too_big', 'source_too_big', 'stdin_too_big', 'not_supported', 'compile_error', 'csharp_error', 'js_error', 'python_error',
];

/** Names of the errors that browsers throw. A library can put anything in the name of its own errors. */
const BROWSER_NAMES = [
  'Error', 'AggregateError', 'EvalError', 'RangeError', 'ReferenceError', 'SyntaxError', 'TypeError', 'URIError',
  'CompileError', 'LinkError', 'RuntimeError',
  'AbortError', 'ConstraintError', 'DataCloneError', 'DataError', 'EncodingError', 'InvalidAccessError', 'InvalidCharacterError', 'InvalidStateError',
  'NetworkError', 'NotAllowedError', 'NotFoundError', 'NotReadableError', 'NotSupportedError', 'OperationError', 'QuotaExceededError',
  'SecurityError', 'TimeoutError', 'UnknownError', 'VersionError',
];

const KNOWN: ReadonlySet<unknown> = new Set([...TOOL_KINDS, ...BROWSER_NAMES]);

/** The kind of an error from the fixed list, or its name when a browser throws it, otherwise 'unexpected'. Never its message. */
export function errorKind(error: unknown): string {
  const { kind, name } = (error ?? {}) as { kind?: unknown; name?: unknown };
  return [kind, name].find((x): x is string => KNOWN.has(x)) ?? 'unexpected';
}

/**
 * The last check before an event is queued or sent. It also cleans events that an older version left in the outbox:
 * they can hold an `errorMessage`, which is not sent any more.
 */
export function guardError<T extends Pick<StatsEvent, 'status' | 'errorType'>>(e: T): T {
  const clean: T & { errorMessage?: unknown } = { ...e, errorType: e.status === 'error' ? (KNOWN.has(e.errorType) ? e.errorType : 'unexpected') : undefined };
  delete clean.errorMessage;
  return clean;
}
