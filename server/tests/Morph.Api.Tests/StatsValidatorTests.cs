using Morph.Api.Features.Stats.Ingest;

namespace Morph.Api.Tests;

public class StatsValidatorTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 12, 12, 0, 0, TimeSpan.Zero);

    internal static StatsEvent Valid() => new(
        Guid.NewGuid(), Guid.NewGuid(), Now.AddMinutes(-5), "json", "pretty", "json", "json",
        1024, "ok", null, null, "0.1.0", "Europe/Warsaw", "pl-PL");

    private static List<string> Run(params StatsEvent[] events) =>
        StatsValidator.Validate(new StatsBatch([.. events]), Now);

    [Fact] public void Valid_event_passes() => Assert.Empty(Run(Valid()));

    [Fact] public void Empty_or_missing_batch_fails()
    {
        Assert.NotEmpty(StatsValidator.Validate(null, Now));
        Assert.NotEmpty(StatsValidator.Validate(new StatsBatch([]), Now));
    }

    [Fact] public void Batch_over_limit_fails() =>
        Assert.NotEmpty(Run(Enumerable.Range(0, StatsValidator.MaxBatchSize + 1).Select(_ => Valid()).ToArray()));

    [Theory]
    [InlineData("my file.csv")]
    [InlineData("../etc/passwd")]
    [InlineData("C:\\secret\\report.csv")]
    public void Extension_cannot_carry_file_names_or_paths(string ext) =>
        Assert.NotEmpty(Run(Valid() with { InputExt = ext }));

    [Fact] public void Tool_must_be_a_slug() => Assert.NotEmpty(Run(Valid() with { Tool = "My Tool!" }));
    [Fact] public void Negative_size_fails() => Assert.NotEmpty(Run(Valid() with { SizeBytes = -1 }));
    [Fact] public void Unknown_status_fails() => Assert.NotEmpty(Run(Valid() with { Status = "maybe" }));
    [Fact] public void Old_events_fail() => Assert.NotEmpty(Run(Valid() with { OccurredAt = Now.AddDays(-91) }));
    [Fact] public void Future_events_fail() => Assert.NotEmpty(Run(Valid() with { OccurredAt = Now.AddDays(2) }));
    [Fact] public void Empty_ids_fail() => Assert.NotEmpty(Run(Valid() with { EventId = Guid.Empty }));
    [Fact] public void Bad_time_zone_fails() => Assert.NotEmpty(Run(Valid() with { TimeZone = "'; drop table" }));

    [Fact] public void Error_message_too_long_fails() =>
        Assert.NotEmpty(Run(Valid() with { Status = "error", ErrorType = "oom", ErrorMessage = new string('x', 501) }));

    [Fact] public void Ok_event_with_error_details_fails() =>
        Assert.NotEmpty(Run(Valid() with { ErrorType = "oom" }));

    [Fact] public void Error_event_with_details_passes() =>
        Assert.Empty(Run(Valid() with { Status = "error", ErrorType = "oom", ErrorMessage = "out of memory" }));

    [Fact] public void Event_shape_has_no_ip_or_content_fields()
    {
        var names = typeof(StatsEvent).GetProperties().Select(p => p.Name.ToLowerInvariant()).ToArray();
        Assert.DoesNotContain(names, n => n == "ip" || n.Contains("ipaddress") || n.Contains("clientip") || n.Contains("content") || n.Contains("filename") || n.Contains("path"));
    }

    [Theory]
    [InlineData("bad\0char")]
    [InlineData("see https://example.com/x")]
    [InlineData("mail me@example.com")]
    [InlineData("open /secret")]
    [InlineData("C:\\Users\\me")]
    public void Error_message_must_be_plain_text(string message) =>
        Assert.NotEmpty(Run(Valid() with { Status = "error", ErrorType = "convert_failed", ErrorMessage = message }));

    [Fact] public void Sanitized_error_message_passes() =>
        Assert.Empty(Run(Valid() with { Status = "error", ErrorType = "convert_failed", ErrorMessage = "Failed on [path] and [file], can't retry" }));
}
