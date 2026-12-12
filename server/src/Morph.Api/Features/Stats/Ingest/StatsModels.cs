namespace Morph.Api.Features.Stats.Ingest;

/// <summary>
/// One usage event. This is the allowlist: nothing else is accepted or stored.
/// Never carries file names, paths, content or the client IP.
/// </summary>
public sealed record StatsEvent(
    Guid EventId,
    Guid InstallId,
    DateTimeOffset OccurredAt,
    string Tool,
    string Converter,
    string InputExt,
    string? OutputExt,
    long SizeBytes,
    string Status,
    string? ErrorType,
    string? ErrorMessage,
    string AppVersion,
    string? TimeZone,
    string? Locale);

public sealed record StatsBatch(List<StatsEvent>? Events);

public sealed record AcceptedResponse(int Received, int Stored);

public sealed record ErrorResponse(string[] Errors);
