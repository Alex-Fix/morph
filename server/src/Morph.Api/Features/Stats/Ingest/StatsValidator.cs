using System.Text.RegularExpressions;

namespace Morph.Api.Features.Stats.Ingest;

public static partial class StatsValidator
{
    public const int MaxBatchSize = 100;
    public const int MaxErrorMessageLength = 500;
    public const long MaxSizeBytes = 64L * 1024 * 1024 * 1024;

    [GeneratedRegex("^[a-z0-9][a-z0-9-]{0,31}$")] private static partial Regex SlugRx();
    [GeneratedRegex("^[a-z0-9]{1,10}$")] private static partial Regex ExtRx();
    [GeneratedRegex(@"^[A-Za-z0-9._+-]{1,32}$")] private static partial Regex VersionRx();
    [GeneratedRegex(@"^[A-Za-z_]+(/[A-Za-z0-9_+-]+){0,2}$")] private static partial Regex TimeZoneRx();
    [GeneratedRegex(@"^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,3}$")] private static partial Regex LocaleRx();
    [GeneratedRegex(@"^[A-Za-z0-9_.-]{1,64}$")] private static partial Regex ErrorTypeRx();

    /// <summary>Privacy backstop: the client sanitizes messages, the server refuses anything that still looks like content.</summary>
    internal static bool IsPlainMessage(string message)
    {
        foreach (var c in message)
            if (char.IsControl(c)) return false;
        return !(message.Contains("://") || message.Contains('@') || message.Contains('\\') || message.Contains('/'));
    }

    public static List<string> Validate(StatsBatch? batch, DateTimeOffset now)
    {
        var errors = new List<string>();
        if (batch?.Events is null || batch.Events.Count == 0)
        {
            errors.Add("events must contain at least one event");
            return errors;
        }
        if (batch.Events.Count > MaxBatchSize)
        {
            errors.Add($"events must contain at most {MaxBatchSize} items");
            return errors;
        }

        for (var i = 0; i < batch.Events.Count; i++)
        {
            var e = batch.Events[i];
            void Bad(string field, string why) => errors.Add($"events[{i}].{field}: {why}");

            if (e is null) { Bad("", "must not be null"); continue; }
            if (e.EventId == Guid.Empty) Bad("eventId", "required");
            if (e.InstallId == Guid.Empty) Bad("installId", "required");
            if (e.OccurredAt > now.AddDays(1) || e.OccurredAt < now.AddDays(-90))
                Bad("occurredAt", "must be within the last 90 days");
            if (e.Tool is null || !SlugRx().IsMatch(e.Tool)) Bad("tool", "invalid");
            if (e.Converter is null || !SlugRx().IsMatch(e.Converter)) Bad("converter", "invalid");
            if (e.InputExt is null || !ExtRx().IsMatch(e.InputExt)) Bad("inputExt", "invalid");
            if (e.OutputExt is not null && !ExtRx().IsMatch(e.OutputExt)) Bad("outputExt", "invalid");
            if (e.SizeBytes < 0 || e.SizeBytes > MaxSizeBytes) Bad("sizeBytes", "out of range");
            if (e.Status is not ("ok" or "error")) Bad("status", "must be ok or error");
            if (e.ErrorType is not null && !ErrorTypeRx().IsMatch(e.ErrorType)) Bad("errorType", "invalid");
            if (e.ErrorMessage is { Length: > MaxErrorMessageLength }) Bad("errorMessage", "too long");
            else if (e.ErrorMessage is not null && !IsPlainMessage(e.ErrorMessage)) Bad("errorMessage", "must be plain text without control characters, urls, paths or e-mail addresses");
            if (e.Status == "ok" && (e.ErrorType is not null || e.ErrorMessage is not null))
                Bad("status", "ok events cannot carry error details");
            if (e.AppVersion is null || !VersionRx().IsMatch(e.AppVersion)) Bad("appVersion", "invalid");
            if (e.TimeZone is not null && (e.TimeZone.Length > 64 || !TimeZoneRx().IsMatch(e.TimeZone))) Bad("timeZone", "invalid");
            if (e.Locale is not null && !LocaleRx().IsMatch(e.Locale)) Bad("locale", "invalid");

            if (errors.Count >= 20) break;
        }
        return errors;
    }
}
