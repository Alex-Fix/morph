using System.Net;
using System.Threading.RateLimiting;
using Morph.Api;
using Morph.Api.Features.Feedback;
using Morph.Api.Features.Stats.Ingest;
using Morph.Api.Features.Stats.Retention;
using Npgsql;

var builder = WebApplication.CreateSlimBuilder(args);

builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.TypeInfoResolverChain.Insert(0, AppJsonContext.Default));
builder.WebHost.ConfigureKestrel(k => k.Limits.MaxRequestBodySize = 256 * 1024);

builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton(_ => NpgsqlDataSource.Create(
    builder.Configuration.GetConnectionString("Morph") ?? "Host=localhost;Database=morph;Username=morph"));
builder.Services.AddSingleton<IStatsRepository, NpgsqlStatsRepository>();
builder.Services.AddSingleton<IFeedbackRepository, NpgsqlFeedbackRepository>();
builder.Services.AddSingleton(RetentionOptions.From(builder.Configuration));
builder.Services.AddHostedService<StatsRetentionService>();

var origins = builder.Configuration.GetSection("Cors:Origins").Get<string[]>() ?? ["http://localhost:4200"];
builder.Services.AddCors(o => o.AddDefaultPolicy(p => p.WithOrigins(origins).WithHeaders("content-type").WithMethods("POST")));

// The client IP is used here, in memory, as the rate-limit partition key. It is never stored or logged.
var permits = builder.Configuration.GetValue("RateLimit:PermitsPerMinute", 30);
builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    o.OnRejected = (ctx, _) =>
    {
        ctx.HttpContext.Response.Headers.RetryAfter = "60";
        return ValueTask.CompletedTask;
    };
    // Feedback is typed by a person, so a few messages an hour per address is plenty and keeps spam out of the database.
    var feedbackPermits = builder.Configuration.GetValue("RateLimit:FeedbackPerHour", 5);
    o.AddPolicy(FeedbackEndpoint.RateLimitPolicy, http =>
        RateLimitPartition.GetFixedWindowLimiter(
            FeedbackEndpoint.PartitionKey(http.Connection.RemoteIpAddress),
            _ => new FixedWindowRateLimiterOptions { PermitLimit = feedbackPermits, Window = TimeSpan.FromHours(1), QueueLimit = 0 }));
    o.AddPolicy(IngestEndpoint.RateLimitPolicy, http =>
        RateLimitPartition.GetSlidingWindowLimiter(
            FeedbackEndpoint.PartitionKey(http.Connection.RemoteIpAddress),
            _ => new SlidingWindowRateLimiterOptions
            {
                PermitLimit = permits,
                Window = TimeSpan.FromMinutes(1),
                SegmentsPerWindow = 6,
                QueueLimit = 0
            }));
});

if (builder.Configuration.GetValue("ForwardedHeaders:Enabled", false))
{
    // Only enable behind a proxy you control, otherwise clients can spoof their IP.
    // With no known proxies or networks the header is ignored and every client shares the proxy's rate-limit bucket, so refuse to start.
    // KnownNetworks (CIDR, for example the pod range 10.42.0.0/16) is for proxies whose address changes, such as pods.
    var knownProxies = builder.Configuration.GetSection("ForwardedHeaders:KnownProxies").Get<string[]>() ?? [];
    var knownNetworks = builder.Configuration.GetSection("ForwardedHeaders:KnownNetworks").Get<string[]>() ?? [];
    if (knownProxies.Length == 0 && knownNetworks.Length == 0)
        throw new InvalidOperationException("ForwardedHeaders:Enabled requires ForwardedHeaders:KnownProxies (the IPs of your reverse proxy) or ForwardedHeaders:KnownNetworks (CIDR ranges).");
    builder.Services.Configure<ForwardedHeadersOptions>(o =>
    {
        o.ForwardedHeaders = Microsoft.AspNetCore.HttpOverrides.ForwardedHeaders.XForwardedFor;
        o.KnownProxies.Clear();
        o.KnownIPNetworks.Clear();
        foreach (var p in knownProxies)
            o.KnownProxies.Add(IPAddress.Parse(p));
        foreach (var n in knownNetworks)
            o.KnownIPNetworks.Add(IPNetwork.Parse(n));
    });
}

var app = builder.Build();

if (builder.Configuration.GetValue("Database:AutoMigrate", app.Environment.IsDevelopment()))
    await Schema.EnsureAsync(app.Services.GetRequiredService<NpgsqlDataSource>());

if (builder.Configuration.GetValue("ForwardedHeaders:Enabled", false)) app.UseForwardedHeaders();

// The API only returns JSON or plain text, so browsers are told to treat every response that way and never to render or cache it.
app.Use(async (ctx, next) =>
{
    ctx.Response.OnStarting(() =>
    {
        var h = ctx.Response.Headers;
        h["X-Content-Type-Options"] = "nosniff";
        h["Referrer-Policy"] = "no-referrer";
        h["Cache-Control"] = "no-store";
        h["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'";
        return Task.CompletedTask;
    });
    await next();
});
app.UseCors();
app.UseRateLimiter();

app.MapGet("/health", () => Results.Text("ok"));
// For uptime monitors, through the proxy as /api/health. 200 when the database answers, 503 when it does not (no details are exposed).
// Polling is cached for a few seconds so that unauthenticated callers cannot hold database connections.
var healthTtl = TimeSpan.FromSeconds(builder.Configuration.GetValue("Health:CacheSeconds", 5));
var healthLock = new object();
var healthAt = DateTimeOffset.MinValue;
var healthOk = false;
app.MapGet("/api/health", async (IStatsRepository repo, TimeProvider time, CancellationToken ct) =>
{
    bool? cached = null;
    lock (healthLock) { if (time.GetUtcNow() - healthAt < healthTtl) cached = healthOk; }
    var ok = cached ?? await repo.PingAsync(ct);
    if (cached is null) lock (healthLock) { healthOk = ok; healthAt = time.GetUtcNow(); }
    return ok
        ? Results.Text("{\"status\":\"ok\"}", "application/json")
        : Results.Text("{\"status\":\"unavailable\"}", "application/json", statusCode: StatusCodes.Status503ServiceUnavailable);
});
app.MapStatsIngest();
app.MapFeedback();

app.Run();

public partial class Program;
