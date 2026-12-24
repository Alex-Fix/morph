using Morph.Api.Features.Stats.Ingest;

namespace Morph.Api.Tests;

public class KnownErrorKindsTests
{
    private static StatsEvent Failed(string? errorType) => StatsValidatorTests.Valid() with { Status = "error", ErrorType = errorType };

    [Theory]
    [InlineData("pdf_read", "pdf_read")]
    [InlineData("not-installed", "not-installed")]
    [InlineData("QuotaExceededError", "QuotaExceededError")]
    [InlineData("unexpected", "unexpected")]
    [InlineData("unknown", "unexpected")]
    [InlineData("Mr.Kowalski", "unexpected")]
    [InlineData("PDF_READ", "unexpected")]
    public void Error_type_is_a_known_kind_or_unexpected(string sent, string stored) =>
        Assert.Equal(stored, KnownErrorKinds.Guard(Failed(sent)).ErrorType);

    [Fact] public void Everything_else_in_the_event_is_kept()
    {
        var failed = Failed("Kowalski");
        Assert.Equal(failed with { ErrorType = "unexpected" }, KnownErrorKinds.Guard(failed));
        Assert.Equal(Failed(null).ErrorType, KnownErrorKinds.Guard(Failed(null)).ErrorType);
        var ok = StatsValidatorTests.Valid();
        Assert.Equal(ok, KnownErrorKinds.Guard(ok));
    }

    /// <summary>The app and the server must know the same kinds, or the server stores "unexpected" for a real one.</summary>
    [Fact] public void List_is_the_same_as_in_the_web_app() =>
        WebSource.AssertSameWords("web/src/app/core/stats/error-kind.ts", KnownErrorKinds.All, "TOOL_KINDS", "BROWSER_NAMES");

    [Fact] public void Every_known_kind_passes_validation() =>
        Assert.All(KnownErrorKinds.All, kind => Assert.Empty(StatsValidator.Validate(new StatsBatch([Failed(kind)]), StatsValidatorTests.Now)));
}
