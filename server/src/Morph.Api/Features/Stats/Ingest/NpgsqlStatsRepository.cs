using Dapper;
using Npgsql;

[module: DapperAot]

namespace Morph.Api.Features.Stats.Ingest;

[DapperAot]
public sealed class NpgsqlStatsRepository(NpgsqlDataSource dataSource) : IStatsRepository
{
    private const string InsertSql = """
        INSERT INTO stats_events
            (event_id, install_id, occurred_at, tool, converter, input_ext, output_ext,
             size_bytes, status, error_type, error_message, app_version, time_zone, locale)
        VALUES
            (@EventId, @InstallId, @OccurredAt, @Tool, @Converter, @InputExt, @OutputExt,
             @SizeBytes, @Status, @ErrorType, @ErrorMessage, @AppVersion, @TimeZone, @Locale)
        ON CONFLICT (event_id) DO NOTHING
        """;

    private const int DeleteBatchSize = 5000;

    private const string DeleteSql = """
        DELETE FROM stats_events
        WHERE event_id IN (SELECT event_id FROM stats_events WHERE received_at < @Cutoff LIMIT 5000 FOR UPDATE SKIP LOCKED)
        """;

    public async Task<bool> PingAsync(CancellationToken ct)
    {
        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromSeconds(2));
            await using var conn = await dataSource.OpenConnectionAsync(timeout.Token);
            await using var cmd = new NpgsqlCommand("SELECT 1", conn);
            await cmd.ExecuteScalarAsync(timeout.Token);
            return true;
        }
        catch (Exception) when (!ct.IsCancellationRequested)
        {
            return false;
        }
    }

    public async Task<int> DeleteReceivedBeforeAsync(DateTimeOffset cutoff, CancellationToken ct)
    {
        await using var conn = await dataSource.OpenConnectionAsync(ct);
        var total = 0;
        int deleted;
        do
        {
            ct.ThrowIfCancellationRequested();
            deleted = await conn.ExecuteAsync(DeleteSql, new { Cutoff = cutoff.UtcDateTime });
            total += deleted;
        } while (deleted == DeleteBatchSize);
        return total;
    }

    public async Task<int> InsertAsync(IReadOnlyList<StatsEvent> events, CancellationToken ct)
    {
        await using var conn = await dataSource.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);
        var stored = 0;
        foreach (var e in events)
        {
            stored += await conn.ExecuteAsync(InsertSql, new
            {
                e.EventId, e.InstallId, OccurredAt = e.OccurredAt.UtcDateTime, e.Tool, e.Converter,
                e.InputExt, e.OutputExt, e.SizeBytes, e.Status, e.ErrorType, e.ErrorMessage,
                e.AppVersion, e.TimeZone, e.Locale
            }, tx);
        }
        await tx.CommitAsync(ct);
        return stored;
    }
}
