namespace Morph.Api.Features.Stats.Ingest;

public static class IngestEndpoint
{
    public const string RateLimitPolicy = "stats";

    public static IEndpointRouteBuilder MapStatsIngest(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/stats", async (StatsBatch batch, IStatsRepository repo, TimeProvider time, CancellationToken ct) =>
        {
            var errors = StatsValidator.Validate(batch, time.GetUtcNow());
            if (errors.Count > 0) return Results.BadRequest(new ErrorResponse([.. errors]));

            var events = batch.Events!.ConvertAll(e => KnownErrorKinds.Guard(KnownExtensions.Guard(e)));
            var stored = await repo.InsertAsync(events, ct);
            return Results.Accepted(value: new AcceptedResponse(events.Count, stored));
        }).RequireRateLimiting(RateLimitPolicy);
        return app;
    }
}
