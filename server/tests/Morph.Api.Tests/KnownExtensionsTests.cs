using Morph.Api.Features.Stats.Ingest;

namespace Morph.Api.Tests;

public class KnownExtensionsTests
{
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
    [Fact] public void List_is_the_same_as_in_the_web_app() =>
        WebSource.AssertSameWords("web/src/app/core/stats/known-ext.ts", KnownExtensions.All, "FIXED", "IMAGE_EXT");
}
