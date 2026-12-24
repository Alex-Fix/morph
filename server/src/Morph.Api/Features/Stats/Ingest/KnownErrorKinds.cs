using System.Collections.Frozen;

namespace Morph.Api.Features.Stats.Ingest;

/// <summary>
/// The only values of <c>errorType</c> that are stored. App versions from before the fixed list (#267) send the name of
/// any error, and a library can put anything there. Unknown values become a fixed word instead of an error, because a
/// rejected event is lost.
/// Mirrors <c>web/src/app/core/stats/error-kind.ts</c>; <c>KnownErrorKindsTests</c> fails when the two lists differ.
/// </summary>
public static class KnownErrorKinds
{
    private const string Fallback = "unexpected";

    public static FrozenSet<string> All { get; } = FrozenSet.Create(StringComparer.Ordinal,
        // any tool
        "tool_error", "unexpected", "worker_crash", "engine_crash", "load_failed", "timeout", "memory_limit", "assets",
        "empty", "too_big", "too_large", "too_long", "too_many_pages", "too_nested", "unsupported", "corrupt", "damaged", "unreadable",
        // images and text recognition
        "canvas_failed", "canvas_unavailable", "decode_failed", "encode_failed", "encode_unsupported", "svg_invalid", "ocr_not_installed", "ocr_start",
        // models (background remover, speech to text)
        "not-installed", "interrupted", "storage", "memory", "oom", "engine", "image", "decode", "failed", "too-large", "too-long",
        // audio and video
        "convert_failed", "copy_failed", "empty_output", "exact_failed", "quick_failed", "no_video", "trim_failed", "trim_outside",
        // PDF and documents
        "pdf_canvas", "pdf_encrypted", "pdf_form_big", "pdf_form_chars", "pdf_form_invalid", "pdf_form_save", "pdf_form_value", "pdf_input",
        "pdf_invalid", "pdf_no_form", "pdf_read", "pdf_too_big", "pdf_unsupported", "pdf_xfa", "docx_invalid",
        // data, archives and text
        "archive_error", "sheet_error", "bad_xml", "empty_file", "unclosed_quote", "format_failed",
        "invalid_base64", "invalid_json", "invalid_jwt", "invalid_url_encoding", "not_text",
        // SQLite
        "sqlite_error", "sql_error", "sql_too_long", "bad_key", "bad_name", "filter_too_long", "no_db", "no_result", "no_table", "not_editable",
        "not_sqlite", "open_transaction", "table_exists", "csv_columns", "csv_empty", "csv_rows", "csv_too_big",
        // code sandboxes
        "bad_files", "bad_job", "input_too_big", "source_too_big", "stdin_too_big", "not_supported", "compile_error", "csharp_error", "js_error", "python_error",
        // names of the errors that browsers throw
        "Error", "AggregateError", "EvalError", "RangeError", "ReferenceError", "SyntaxError", "TypeError", "URIError",
        "CompileError", "LinkError", "RuntimeError",
        "AbortError", "ConstraintError", "DataCloneError", "DataError", "EncodingError", "InvalidAccessError", "InvalidCharacterError", "InvalidStateError",
        "NetworkError", "NotAllowedError", "NotFoundError", "NotReadableError", "NotSupportedError", "OperationError", "QuotaExceededError",
        "SecurityError", "TimeoutError", "UnknownError", "VersionError");

    /// <summary>Replaces an unknown error type. Call it on validated events, before they are stored.</summary>
    public static StatsEvent Guard(StatsEvent e) =>
        e.ErrorType is null || All.Contains(e.ErrorType) ? e : e with { ErrorType = Fallback };
}
