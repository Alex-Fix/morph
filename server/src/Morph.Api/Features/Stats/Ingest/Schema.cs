using Npgsql;

namespace Morph.Api.Features.Stats.Ingest;

public static class Schema
{
    // Deliberately no ip column: the client IP is never stored.
    // error_message is not written any more (#267); only rows from before that have it, until the retention job deletes them.
    private const string Sql = """
        CREATE TABLE IF NOT EXISTS stats_events (
            event_id      uuid PRIMARY KEY,
            install_id    uuid NOT NULL,
            occurred_at   timestamptz NOT NULL,
            received_at   timestamptz NOT NULL DEFAULT now(),
            tool          text NOT NULL,
            converter     text NOT NULL,
            input_ext     text NOT NULL,
            output_ext    text NULL,
            size_bytes    bigint NOT NULL,
            status        text NOT NULL CHECK (status IN ('ok','error')),
            error_type    text NULL,
            error_message text NULL,
            app_version   text NOT NULL,
            time_zone     text NULL,
            locale        text NULL
        );
        CREATE INDEX IF NOT EXISTS ix_stats_events_occurred_at ON stats_events (occurred_at);
        CREATE INDEX IF NOT EXISTS ix_stats_events_received_at ON stats_events (received_at);
        CREATE INDEX IF NOT EXISTS ix_stats_events_tool ON stats_events (tool, occurred_at);
        -- Bug reports and feature requests that people choose to send. Free text they wrote; no IP, no install id.
        CREATE TABLE IF NOT EXISTS feedback (
            id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            created_at    timestamptz NOT NULL DEFAULT now(),
            kind          text NOT NULL CHECK (kind IN ('bug','feature')),
            message       text NOT NULL,
            contact       text NULL,
            app_version   text NULL,
            page          text NULL,
            status        text NOT NULL DEFAULT 'new'
        );
        CREATE INDEX IF NOT EXISTS ix_feedback_created_at ON feedback (created_at);
        """;

    public static async Task EnsureAsync(NpgsqlDataSource dataSource, CancellationToken ct = default)
    {
        await using var cmd = dataSource.CreateCommand(Sql);
        await cmd.ExecuteNonQueryAsync(ct);
    }
}
