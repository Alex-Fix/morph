using System.Text.RegularExpressions;
using Morph.Api.Features.Stats.Ingest;

namespace Morph.Api.Tests;

public partial class KnownExtensionsTests
{
    private const string WebList = "web/src/app/core/stats/known-ext.ts";

    private static StatsEvent Guard(string tool, string converter, string inputExt = "txt", string? outputExt = null) =>
        KnownExtensions.Guard(StatsValidatorTests.Valid() with { Tool = tool, Converter = converter, InputExt = inputExt, OutputExt = outputExt });

    [Theory]
    [InlineData("csv", "csv")]
    [InlineData("7z", "7z")]
    [InlineData("none", "none")]
    [InlineData("img", "img")]
    [InlineData("smith", "other")]
    [InlineData("passwd1", "other")]
    public void Input_and_output_extensions_are_known_or_other(string sent, string stored)
    {
        var e = Guard("hash", "sha-256", sent, sent);
        Assert.Equal(stored, e.InputExt);
        Assert.Equal(stored, e.OutputExt);
    }

    [Fact] public void Missing_output_extension_stays_missing() => Assert.Null(Guard("hash", "sha-256").OutputExt);

    [Theory]
    [InlineData("video", "mov-to-mp4", "mov-to-mp4")]
    [InlineData("video", "smith-to-mp4", "unknown-to-mp4")]
    [InlineData("video", "unknown-to-gif", "unknown-to-gif")]
    [InlineData("audio", "smith-to-mp3", "unknown-to-mp3")]
    [InlineData("audio", "wav-to-wav-copy", "wav-to-wav-copy")]
    [InlineData("audio", "smith-to-bin-copy", "unknown-to-bin-copy")]
    [InlineData("audio", "mov-to-smith-to-mp3", "unknown-to-mp3")]
    [InlineData("video", "trim-copy", "trim-copy")]
    [InlineData("video", "trim-exact", "trim-exact")]
    [InlineData("audio", "transcribe-tiny", "transcribe-tiny")]
    [InlineData("qr", "text-to-png", "text-to-png")]
    [InlineData("types", "json-to-typescript", "json-to-typescript")]
    [InlineData("docs", "docx-to-html", "docx-to-html")]
    public void Converter_keeps_its_form_without_the_unknown_extension(string tool, string sent, string stored) =>
        Assert.Equal(stored, Guard(tool, sent).Converter);

    [Fact] public void Everything_else_in_the_event_is_kept()
    {
        var e = StatsValidatorTests.Valid();
        Assert.Equal(e, KnownExtensions.Guard(e));
    }

    /// <summary>The app and the server must know the same extensions, or the server stores "other" for a real one.</summary>
    [Fact] public void List_is_the_same_as_in_the_web_app()
    {
        var source = LineCommentRx().Replace(File.ReadAllText(Path.Combine(RepositoryRoot(), WebList)), "");
        var lists = ListRx().Matches(source).ToDictionary(m => m.Groups["name"].Value, m => m.Groups["items"].Value);
        Assert.Equal(["FIXED", "IMAGE_EXT", "KNOWN"], lists.Keys.Order(StringComparer.Ordinal));
        // KNOWN is made of the two other lists and its own items; a new spread would be missed below.
        Assert.Equal(["FIXED", "IMAGE_EXT"], SpreadRx().Matches(lists["KNOWN"]).Select(m => m.Groups[1].Value).Order(StringComparer.Ordinal));

        var web = lists.Values.SelectMany(items => ItemRx().Matches(items)).Select(m => m.Groups[1].Value).ToHashSet();
        Assert.True(web.SetEquals(KnownExtensions.All),
            $"{WebList} and KnownExtensions.cs differ. Only in the web app: [{string.Join(", ", web.Except(KnownExtensions.All))}]. " +
            $"Only on the server: [{string.Join(", ", KnownExtensions.All.Except(web))}].");
    }

    private static string RepositoryRoot()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
            if (File.Exists(Path.Combine(dir.FullName, WebList))) return dir.FullName;
        throw new FileNotFoundException($"{WebList} was not found above {AppContext.BaseDirectory}");
    }

    [GeneratedRegex(@"^\s*//.*$", RegexOptions.Multiline)] private static partial Regex LineCommentRx();
    [GeneratedRegex(@"\bconst (?<name>[A-Z_]+)\b[^=;]*=\s*(?:new Set\()?\[(?<items>[^\]]*)\]")] private static partial Regex ListRx();
    [GeneratedRegex(@"\.\.\.(\w+)")] private static partial Regex SpreadRx();
    [GeneratedRegex("'([^']+)'")] private static partial Regex ItemRx();
}
