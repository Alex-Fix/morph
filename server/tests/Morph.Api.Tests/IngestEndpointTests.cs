using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Morph.Api.Features.Stats.Ingest;

namespace Morph.Api.Tests;

public class IngestEndpointTests
{
    private sealed class FakeRepo : IStatsRepository
    {
        private readonly HashSet<Guid> _seen = [];
        public int Calls;
        public readonly List<StatsEvent> Stored = [];
        public bool Healthy = true;
        public Task<bool> PingAsync(CancellationToken ct) => Task.FromResult(Healthy);
        public Task<int> DeleteReceivedBeforeAsync(DateTimeOffset cutoff, CancellationToken ct) => Task.FromResult(0);
        public Task<int> InsertAsync(IReadOnlyList<StatsEvent> events, CancellationToken ct)
        {
            Calls++;
            var added = events.Where(e => _seen.Add(e.EventId)).ToList();
            Stored.AddRange(added);
            return Task.FromResult(added.Count);
        }
    }

    private static (HttpClient client, FakeRepo repo) Create(int permits = 30, int healthCacheSeconds = 0)
    {
        var repo = new FakeRepo();
        var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(b =>
        {
            b.UseSetting("Database:AutoMigrate", "false");
            b.UseSetting("Retention:Months", "0");
            b.UseSetting("Health:CacheSeconds", healthCacheSeconds.ToString(System.Globalization.CultureInfo.InvariantCulture));
            b.UseSetting("RateLimit:PermitsPerMinute", permits.ToString(System.Globalization.CultureInfo.InvariantCulture));
            b.ConfigureServices(s =>
            {
                s.AddSingleton<IStatsRepository>(repo);
                s.AddSingleton<TimeProvider>(new FixedTime());
            });
        });
        return (factory.CreateClient(), repo);
    }

    private sealed class FixedTime : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => new(2026, 12, 12, 12, 0, 0, TimeSpan.Zero);
    }

    private static StatsBatch Batch(params StatsEvent[] e) => new([.. e]);

    [Fact] public async Task Health_is_ok()
    {
        var (c, _) = Create();
        Assert.Equal("ok", await c.GetStringAsync("/health"));
    }

    [Fact] public async Task Api_health_reports_database_state()
    {
        var (c, repo) = Create();
        var ok = await c.GetAsync("/api/health");
        Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
        Assert.Equal("{\"status\":\"ok\"}", await ok.Content.ReadAsStringAsync());
        Assert.Equal("no-store", ok.Headers.CacheControl?.ToString());
        repo.Healthy = false;
        var down = await c.GetAsync("/api/health");
        Assert.Equal(HttpStatusCode.ServiceUnavailable, down.StatusCode);
        Assert.Equal("{\"status\":\"unavailable\"}", await down.Content.ReadAsStringAsync());
    }

    [Fact] public async Task Api_health_answers_from_a_short_cache()
    {
        var (c, repo) = Create(healthCacheSeconds: 60);
        Assert.Equal(HttpStatusCode.OK, (await c.GetAsync("/api/health")).StatusCode);
        repo.Healthy = false;
        Assert.Equal(HttpStatusCode.OK, (await c.GetAsync("/api/health")).StatusCode);
    }

    [Fact] public async Task Responses_carry_security_headers()
    {
        var (c, _) = Create();
        var r = await c.GetAsync("/health");
        Assert.Equal("nosniff", r.Headers.GetValues("X-Content-Type-Options").Single());
        Assert.Equal("no-store", r.Headers.GetValues("Cache-Control").Single());
        Assert.Contains("frame-ancestors 'none'", r.Headers.GetValues("Content-Security-Policy").Single());
        var bad = await c.PostAsync("/api/stats", new StringContent("{}", System.Text.Encoding.UTF8, "application/json"));
        Assert.True(bad.Headers.Contains("X-Content-Type-Options"));
    }

    [Fact] public async Task Rate_limited_and_preflight_responses_carry_security_headers()
    {
        var (c, _) = Create(permits: 1);
        var ok = await c.PostAsJsonAsync("/api/stats", Batch(StatsValidatorTests.Valid()), AppJsonContext.Default.StatsBatch);
        var limited = await c.PostAsJsonAsync("/api/stats", Batch(StatsValidatorTests.Valid()), AppJsonContext.Default.StatsBatch);
        Assert.Equal(HttpStatusCode.TooManyRequests, limited.StatusCode);
        Assert.Equal("nosniff", limited.Headers.GetValues("X-Content-Type-Options").Single());
        Assert.Equal("no-referrer", limited.Headers.GetValues("Referrer-Policy").Single());
        var pre = new HttpRequestMessage(HttpMethod.Options, "/api/stats");
        pre.Headers.Add("Origin", "http://localhost:4200");
        pre.Headers.Add("Access-Control-Request-Method", "POST");
        var preflight = await c.SendAsync(pre);
        Assert.True(preflight.Headers.Contains("X-Content-Type-Options"));
        Assert.True(ok.Headers.Contains("Cache-Control"));
    }

    [Fact] public async Task Valid_batch_is_accepted()
    {
        var (c, repo) = Create();
        var r = await c.PostAsJsonAsync("/api/stats", Batch(StatsValidatorTests.Valid()), AppJsonContext.Default.StatsBatch);
        Assert.Equal(HttpStatusCode.Accepted, r.StatusCode);
        Assert.Equal(1, repo.Calls);
    }

    [Fact] public async Task Invalid_batch_is_rejected_and_not_stored()
    {
        var (c, repo) = Create();
        var bad = StatsValidatorTests.Valid() with { InputExt = "my file.csv" };
        var r = await c.PostAsJsonAsync("/api/stats", Batch(bad), AppJsonContext.Default.StatsBatch);
        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
        Assert.Equal(0, repo.Calls);
    }

    [Fact] public async Task Name_fragments_from_old_app_versions_are_stored_as_fixed_words()
    {
        var (c, repo) = Create();
        var old = StatsValidatorTests.Valid() with { Tool = "video", Converter = "smith-to-mp4", InputExt = "smith", OutputExt = "kowalski" };
        var r = await c.PostAsJsonAsync("/api/stats", Batch(old, StatsValidatorTests.Valid()), AppJsonContext.Default.StatsBatch);
        Assert.Equal(HttpStatusCode.Accepted, r.StatusCode);
        Assert.Equal(2, repo.Stored.Count);
        Assert.Equal(old with { Converter = "unknown-to-mp4", InputExt = "other", OutputExt = "other" }, repo.Stored[0]);
    }

    /// <summary>What app versions from before #267 send, as raw JSON: the event type has no such field any more.</summary>
    [Theory]
    [InlineData("error", "\"Cannot open Mr.Kowalski\"")]
    [InlineData("error", "\"see https://example.com/kowalski or me@kowalski.pl, C:\\\\Users\\\\kowalski \\u0000\"")]
    [InlineData("error", "null")]
    [InlineData("error", "{\"text\":[\"kowalski\",7]}")]
    [InlineData("ok", "\"kowalski\"")]
    public async Task Error_message_from_old_app_versions_is_discarded_and_the_event_kept(string status, string message)
    {
        var (c, repo) = Create();
        var r = await PostOldEvent(c, status, status == "error" ? "Kowalski" : null, message);
        Assert.Equal(HttpStatusCode.Accepted, r.StatusCode);
        var stored = Assert.Single(repo.Stored);
        Assert.Equal(status == "error" ? "unexpected" : null, stored.ErrorType);
        Assert.DoesNotContain("kowalski", stored.ToString(), StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("kowalski", await r.Content.ReadAsStringAsync(), StringComparison.OrdinalIgnoreCase);
    }

    [Fact] public async Task Error_message_of_any_length_is_discarded()
    {
        var (c, repo) = Create();
        var r = await PostOldEvent(c, "error", "pdf_read", $"\"{new string('x', 5000)}\"");
        Assert.Equal(HttpStatusCode.Accepted, r.StatusCode);
        Assert.Equal("pdf_read", Assert.Single(repo.Stored).ErrorType);
    }

    private static Task<HttpResponseMessage> PostOldEvent(HttpClient c, string status, string? errorType, string messageJson)
    {
        var e = StatsValidatorTests.Valid() with { Status = status, ErrorType = errorType };
        var json = System.Text.Json.JsonSerializer.Serialize(Batch(e), AppJsonContext.Default.StatsBatch)
            .Replace("\"appVersion\":", $"\"errorMessage\":{messageJson},\"appVersion\":", StringComparison.Ordinal);
        Assert.Contains("errorMessage", json, StringComparison.Ordinal);
        return c.PostAsync("/api/stats", new StringContent(json, System.Text.Encoding.UTF8, "application/json"));
    }

    [Fact] public async Task Duplicate_event_id_is_stored_once()
    {
        var (c, _) = Create();
        var e = StatsValidatorTests.Valid();
        await c.PostAsJsonAsync("/api/stats", Batch(e), AppJsonContext.Default.StatsBatch);
        var r = await c.PostAsJsonAsync("/api/stats", Batch(e), AppJsonContext.Default.StatsBatch);
        var body = await r.Content.ReadFromJsonAsync(AppJsonContext.Default.AcceptedResponse);
        Assert.Equal(0, body!.Stored);
    }

    [Fact] public async Task Oversized_body_is_rejected()
    {
        var (c, repo) = Create();
        var big = new StringContent(new string('x', 300 * 1024), System.Text.Encoding.UTF8, "application/json");
        var r = await c.PostAsync("/api/stats", big);
        Assert.True(r.StatusCode is HttpStatusCode.RequestEntityTooLarge or HttpStatusCode.BadRequest);
        Assert.Equal(0, repo.Calls);
    }

    [Fact] public async Task Rate_limit_returns_429_with_retry_after()
    {
        var (c, _) = Create(permits: 3);
        HttpResponseMessage? last = null;
        for (var i = 0; i < 4; i++)
            last = await c.PostAsJsonAsync("/api/stats", Batch(StatsValidatorTests.Valid()), AppJsonContext.Default.StatsBatch);
        Assert.Equal(HttpStatusCode.TooManyRequests, last!.StatusCode);
        Assert.True(last.Headers.Contains("Retry-After"));
    }

    [Fact] public void Forwarded_headers_without_known_proxies_fail_at_startup()
    {
        var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(b =>
        {
            b.UseSetting("Database:AutoMigrate", "false");
            b.UseSetting("ForwardedHeaders:Enabled", "true");
        });
        Assert.ThrowsAny<Exception>(() => factory.CreateClient());
    }

    // Behind a pod-network proxy: the peer is made to look like 10.42.0.7, the real visitor comes in X-Forwarded-For.
    private sealed class PeerFilter(string peer) : Microsoft.AspNetCore.Hosting.IStartupFilter
    {
        public Action<Microsoft.AspNetCore.Builder.IApplicationBuilder> Configure(Action<Microsoft.AspNetCore.Builder.IApplicationBuilder> next) => app =>
        {
            app.Use(async (HttpContext ctx, Func<Task> n) => { ctx.Connection.RemoteIpAddress = IPAddress.Parse(peer); await n(); });
            next(app);
        };
    }

    private static HttpClient ForwardedClient(string peer)
    {
        var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(b =>
        {
            b.UseSetting("Database:AutoMigrate", "false");
            b.UseSetting("Retention:Months", "0");
            b.UseSetting("RateLimit:PermitsPerMinute", "1");
            b.UseSetting("ForwardedHeaders:Enabled", "true");
            b.UseSetting("ForwardedHeaders:KnownNetworks:0", "10.42.0.0/16");
            b.ConfigureServices(s =>
            {
                s.AddSingleton<IStatsRepository>(new FakeRepo());
                s.AddSingleton<TimeProvider>(new FixedTime());
                s.AddSingleton<Microsoft.AspNetCore.Hosting.IStartupFilter>(new PeerFilter(peer));
            });
        });
        return factory.CreateClient();
    }

    private static async Task<HttpStatusCode> PostFrom(HttpClient c, string visitor)
    {
        var req = new HttpRequestMessage(HttpMethod.Post, "/api/stats") { Content = JsonContent.Create(Batch(StatsValidatorTests.Valid()), options: null, mediaType: null) };
        req.Headers.Add("X-Forwarded-For", visitor);
        return (await c.SendAsync(req)).StatusCode;
    }

    [Fact] public async Task Known_network_proxy_gives_each_visitor_their_own_rate_limit_bucket()
    {
        var c = ForwardedClient("10.42.0.7");
        Assert.NotEqual(HttpStatusCode.TooManyRequests, await PostFrom(c, "203.0.113.1"));
        Assert.NotEqual(HttpStatusCode.TooManyRequests, await PostFrom(c, "203.0.113.2"));
        Assert.Equal(HttpStatusCode.TooManyRequests, await PostFrom(c, "203.0.113.1"));
    }

    [Fact] public async Task Peer_outside_the_known_networks_cannot_pick_its_address()
    {
        var c = ForwardedClient("192.168.1.5");
        Assert.NotEqual(HttpStatusCode.TooManyRequests, await PostFrom(c, "203.0.113.1"));
        Assert.Equal(HttpStatusCode.TooManyRequests, await PostFrom(c, "203.0.113.2"));
    }
}
