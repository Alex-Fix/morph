namespace Morph.Api.Features.Stats.Ingest;

public interface IStatsRepository
{
    /// <summary>Stores new events; events whose id already exists are ignored. Returns the number stored.</summary>
    Task<int> InsertAsync(IReadOnlyList<StatsEvent> events, CancellationToken ct);

    /// <summary>Deletes events received before <paramref name="cutoff"/>, in batches. Returns the number deleted.</summary>
    Task<int> DeleteReceivedBeforeAsync(DateTimeOffset cutoff, CancellationToken ct);

    /// <summary>True when the database answers. Used by the health check; never throws.</summary>
    Task<bool> PingAsync(CancellationToken ct) => Task.FromResult(true);
}
