using Morph.Api.Features.Stats.Ingest;

namespace Morph.Api.Features.Stats.Retention;

/// <summary>How long stats events are kept. Months of 0 keeps everything (no cleanup).</summary>
public sealed record RetentionOptions(int Months, TimeSpan Interval)
{
    public const int DefaultMonths = 13;
    public const int MaxMonths = 120;

    public static RetentionOptions From(IConfiguration config)
    {
        var months = config.GetValue("Retention:Months", DefaultMonths);
        var hours = config.GetValue("Retention:IntervalHours", 24);
        if (months is < 0 or > MaxMonths)
            throw new InvalidOperationException($"Retention:Months must be between 0 and {MaxMonths} (0 keeps everything).");
        if (hours is < 1 or > 24 * 31)
            throw new InvalidOperationException("Retention:IntervalHours must be between 1 and 744.");
        return new RetentionOptions(months, TimeSpan.FromHours(hours));
    }

    /// <summary>The moment before which events are deleted, or null when nothing is deleted.</summary>
    public DateTimeOffset? Cutoff(DateTimeOffset now) => Months == 0 ? null : now.ToUniversalTime().AddMonths(-Months);
}

/// <summary>Deletes stats events older than the retention period, once at start-up and then on a schedule.</summary>
public sealed class StatsRetentionService(
    IStatsRepository repository, RetentionOptions options, TimeProvider time, ILogger<StatsRetentionService> log) : BackgroundService
{
    /// <summary>One cleanup pass. Returns the number of events deleted. Only the count is logged.</summary>
    public async Task<int> RunOnceAsync(CancellationToken ct)
    {
        var cutoff = options.Cutoff(time.GetUtcNow());
        if (cutoff is null) return 0;
        var deleted = await repository.DeleteReceivedBeforeAsync(cutoff.Value, ct);
        if (deleted > 0) log.LogInformation("Stats retention: deleted {Count} events older than {Months} months", deleted, options.Months);
        return deleted;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (options.Months == 0)
        {
            log.LogWarning("Stats retention is off (Retention:Months = 0): events are kept forever");
            return;
        }
        try
        {
            await Task.Delay(TimeSpan.FromMinutes(1), time, stoppingToken); // let the app start first
            using var timer = new PeriodicTimer(options.Interval, time);
            do
            {
                try { await RunOnceAsync(stoppingToken); }
                catch (Exception e) when (e is not OperationCanceledException)
                {
                    log.LogError(e, "Stats retention pass failed; will retry at the next interval");
                }
            } while (await timer.WaitForNextTickAsync(stoppingToken));
        }
        catch (OperationCanceledException) { }
    }
}
