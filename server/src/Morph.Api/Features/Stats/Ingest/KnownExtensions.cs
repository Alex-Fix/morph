using System.Collections.Frozen;

namespace Morph.Api.Features.Stats.Ingest;

/// <summary>
/// The only extensions that are stored. What follows the last dot of a file name can be part of the name
/// ("Letter to Mr.Smith"), and app versions from before the fixed list (#264) still send it. Unknown values become a
/// fixed word instead of an error, because a rejected event is lost.
/// Mirrors <c>web/src/app/core/stats/known-ext.ts</c>; <c>KnownExtensionsTests</c> fails when the two lists differ.
/// </summary>
public static class KnownExtensions
{
    private const string To = "-to-";

    public static FrozenSet<string> All { get; } = FrozenSet.Create(StringComparer.Ordinal,
        // words that stand for "no file", "several files" or "some other kind"
        "none", "other", "unknown", "many", "img", "bin",
        // images
        "png", "jpg", "jpeg", "jfif", "webp", "gif", "bmp", "avif", "heic", "heif", "tif", "tiff", "svg", "ico", "jxl",
        // audio and video
        "mp3", "m4a", "aac", "wav", "flac", "ogg", "oga", "opus", "wma", "aif", "aiff", "amr", "mka",
        "mp4", "m4v", "mov", "webm", "mkv", "avi", "ogv", "mpg", "mpeg", "wmv", "flv", "3gp", "mts", "m2ts",
        // music notes
        "mid", "musicxml",
        // text, data and code
        "txt", "md", "markdown", "json", "yaml", "yml", "toml", "xml", "csv", "tsv", "html", "htm", "css", "sql", "log", "js", "ts", "py", "cs",
        "srt", "vtt", "ass", "ssa",
        // documents and databases
        "pdf", "doc", "docx", "odt", "rtf", "xls", "xlsx", "xlsm", "ods", "ppt", "pptx", "epub", "db", "db3", "sqlite", "sqlite3",
        // archives and programs
        "zip", "tar", "tgz", "gz", "bz2", "xz", "7z", "rar", "zst", "exe", "msi", "dmg", "iso", "apk", "deb", "rpm", "jar");

    /// <summary>Replaces what could be a piece of a file name. Call it on validated events, before they are stored.</summary>
    public static StatsEvent Guard(StatsEvent e) => e with
    {
        Converter = GuardConverter(e.Tool, e.Converter),
        InputExt = Known(e.InputExt, "other"),
        OutputExt = e.OutputExt is null ? null : Known(e.OutputExt, "other"),
    };

    /// <summary>
    /// Audio and video put the input extension in the converter ("mov-to-mp4", "wav-to-wav-copy"). Every other form
    /// ("trim-copy", "transcribe-tiny", the converters of other tools) is a fixed word of the app and stays as it is.
    /// </summary>
    private static string GuardConverter(string tool, string converter)
    {
        if (tool is not ("audio" or "video")) return converter;
        var to = converter.LastIndexOf(To, StringComparison.Ordinal);
        return to < 0 ? converter : Known(converter[..to], "unknown") + converter[to..];
    }

    private static string Known(string ext, string fallback) => All.Contains(ext) ? ext : fallback;
}
