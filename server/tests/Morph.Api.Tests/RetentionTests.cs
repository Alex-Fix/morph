using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Morph.Api.Features.Stats.Ingest;
using Morph.Api.Features.Stats.Retention;

namespace Morph.Api.Tests;

public class RetentionTests
{
    private sealed class Repo : IStatsRepository
    {
        public DateTimeOffset? Cutoff;
        public int Calls;
        public int ToDelete = 7;
        public Task<int> InsertAsync(IReadOnlyList<StatsEvent> events, CancellationToken ct) => Task.FromResult(0);
        public Task<int> DeleteReceivedBeforeAsync(DateTimeOffset cutoff, CancellationToken ct)
        {
            Cutoff = cutoff;
            Calls++;
            return Task.FromResult(ToDelete);
        }
    }

    private sealed class FixedTime(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    private static IConfiguration Config(params (string, string)[] values) =>
        new ConfigurationBuilder().AddInMemoryCollection(values.Select(v => new KeyValuePair<string, string?>(v.Item1, v.Item2))).Build();

    [Fact] public void Defaults_to_13_months_and_daily()
    {
        var o = RetentionOptions.From(Config());
        Assert.Equal(13, o.Months);
        Assert.Equal(TimeSpan.FromHours(24), o.Interval);
    }

    [Fact] public void Cutoff_is_months_before_now_in_utc()
    {
        var o = new RetentionOptions(13, TimeSpan.FromHours(24));
        var now = new DateTimeOffset(2026, 12, 13, 22, 0, 0, TimeSpan.FromHours(2));
        Assert.Equal(new DateTimeOffset(2025, 11, 13, 20, 0, 0, TimeSpan.Zero), o.Cutoff(now));
    }

    [Fact] public void Cutoff_handles_month_ends()
    {
        var o = new RetentionOptions(1, TimeSpan.FromHours(1));
        Assert.Equal(new DateTimeOffset(2026, 2, 28, 0, 0, 0, TimeSpan.Zero), o.Cutoff(new DateTimeOffset(2026, 3, 31, 0, 0, 0, TimeSpan.Zero)));
    }

    [Fact] public void Zero_months_keeps_everything()
    {
        Assert.Null(new RetentionOptions(0, TimeSpan.FromHours(1)).Cutoff(DateTimeOffset.UtcNow));
    }

    [Theory]
    [InlineData("-1")] [InlineData("121")] [InlineData("abc")]
    public void Bad_months_are_refused_at_start_up(string months)
    {
        Assert.ThrowsAny<Exception>(() => RetentionOptions.From(Config(("Retention:Months", months))));
    }

    [Theory]
    [InlineData("0")] [InlineData("745")]
    public void Bad_interval_is_refused_at_start_up(string hours)
    {
        Assert.Throws<InvalidOperationException>(() => RetentionOptions.From(Config(("Retention:IntervalHours", hours))));
    }

    [Fact] public async Task A_pass_deletes_before_the_cutoff_and_reports_the_count()
    {
        var repo = new Repo();
        var now = new DateTimeOffset(2026, 12, 13, 0, 0, 0, TimeSpan.Zero);
        var svc = new StatsRetentionService(repo, new RetentionOptions(13, TimeSpan.FromHours(24)), new FixedTime(now), NullLogger<StatsRetentionService>.Instance);
        Assert.Equal(7, await svc.RunOnceAsync(CancellationToken.None));
        Assert.Equal(new DateTimeOffset(2025, 11, 13, 0, 0, 0, TimeSpan.Zero), repo.Cutoff);
    }

    [Fact] public async Task The_service_does_nothing_and_ends_when_retention_is_off()
    {
        var repo = new Repo();
        var svc = new StatsRetentionService(repo, new RetentionOptions(0, TimeSpan.FromHours(1)), TimeProvider.System, NullLogger<StatsRetentionService>.Instance);
        await svc.StartAsync(CancellationToken.None);
        await svc.ExecuteTask!.WaitAsync(TimeSpan.FromSeconds(5));
        await svc.StopAsync(CancellationToken.None);
        Assert.Equal(0, repo.Calls);
    }

    [Fact] public async Task The_service_stops_promptly_while_waiting_for_its_first_pass()
    {
        var repo = new Repo();
        var svc = new StatsRetentionService(repo, new RetentionOptions(13, TimeSpan.FromHours(1)), TimeProvider.System, NullLogger<StatsRetentionService>.Instance);
        await svc.StartAsync(CancellationToken.None);
        await svc.StopAsync(CancellationToken.None).WaitAsync(TimeSpan.FromSeconds(5));
        Assert.Equal(0, repo.Calls);
    }

    [Fact] public async Task A_pass_with_retention_off_touches_nothing()
    {
        var repo = new Repo();
        var svc = new StatsRetentionService(repo, new RetentionOptions(0, TimeSpan.FromHours(24)), TimeProvider.System, NullLogger<StatsRetentionService>.Instance);
        Assert.Equal(0, await svc.RunOnceAsync(CancellationToken.None));
        Assert.Equal(0, repo.Calls);
    }
}
