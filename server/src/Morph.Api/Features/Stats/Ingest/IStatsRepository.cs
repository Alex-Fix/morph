namespace Morph.Api.Features.Stats.Ingest;

public interface IStatsRepository
{
    /// <summary>Stores new events; events whose id already exists are ignored. Returns the number stored.</summary>
    Task<int> InsertAsync(IReadOnlyList<StatsEvent> events, CancellationToken ct);
}
