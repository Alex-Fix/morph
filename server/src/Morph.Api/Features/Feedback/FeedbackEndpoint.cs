using Morph.Api.Features.Stats.Ingest;

namespace Morph.Api.Features.Feedback;

public static class FeedbackEndpoint
{
    public const string RateLimitPolicy = "feedback";

    /// <summary>One bucket per IPv4 address, or per /64 for IPv6 (a single customer usually owns a whole /64, so rotating inside it must not reset the limit).</summary>
    public static string PartitionKey(System.Net.IPAddress? ip)
    {
        if (ip is null) return "none";
        if (ip.IsIPv4MappedToIPv6) ip = ip.MapToIPv4();
        if (ip.AddressFamily != System.Net.Sockets.AddressFamily.InterNetworkV6) return ip.ToString();
        var b = ip.GetAddressBytes();
        return Convert.ToHexString(b, 0, 8);
    }

    public static IEndpointRouteBuilder MapFeedback(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/feedback", async (FeedbackSubmission? body, IFeedbackRepository repo, CancellationToken ct) =>
        {
            var errors = FeedbackValidator.Validate(body);
            if (errors.Count > 0) return Results.BadRequest(new ErrorResponse([.. errors]));
            // A filled-in trap field means a bot. It is told everything went fine and nothing is stored.
            if (!string.IsNullOrWhiteSpace(body!.Website)) return Results.Accepted(value: new FeedbackAccepted(true));

            var contact = string.IsNullOrWhiteSpace(body.Contact) ? null : body.Contact.Trim();
            await repo.AddAsync(body.Kind!, body.Message!.Trim(), contact, body.AppVersion, body.Page, ct);
            return Results.Accepted(value: new FeedbackAccepted(true));
        }).RequireRateLimiting(RateLimitPolicy);
        return app;
    }
}
