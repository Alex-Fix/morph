using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Morph.Api.Features.Feedback;
using Morph.Api.Features.Stats.Ingest;

namespace Morph.Api.Tests;

public class FeedbackEndpointTests
{
    private sealed class FakeRepo : IFeedbackRepository
    {
        public readonly List<(string Kind, string Message, string? Contact, string? Version, string? Page)> Rows = [];
        public Task AddAsync(string kind, string message, string? contact, string? appVersion, string? page, CancellationToken ct)
        {
            Rows.Add((kind, message, contact, appVersion, page));
            return Task.CompletedTask;
        }
    }

    private sealed class NoStats : IStatsRepository
    {
        public Task<int> InsertAsync(IReadOnlyList<StatsEvent> events, CancellationToken ct) => Task.FromResult(0);
        public Task<int> DeleteReceivedBeforeAsync(DateTimeOffset cutoff, CancellationToken ct) => Task.FromResult(0);
    }

    private static (HttpClient client, FakeRepo repo) Create(int perHour = 5)
    {
        var repo = new FakeRepo();
        var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(b =>
        {
            b.UseSetting("Database:AutoMigrate", "false");
            b.UseSetting("Retention:Months", "0");
            b.UseSetting("RateLimit:FeedbackPerHour", perHour.ToString(System.Globalization.CultureInfo.InvariantCulture));
            b.ConfigureServices(s =>
            {
                s.AddSingleton<IFeedbackRepository>(repo);
                s.AddSingleton<IStatsRepository>(new NoStats());
            });
        });
        return (factory.CreateClient(), repo);
    }

    private static FeedbackSubmission Good(string? website = null) =>
        new("bug", "  The JSON page loses my text when I switch tabs.  ", " me@example.com ", "0.1.0", "/json", website);

    private static Task<HttpResponseMessage> Send(HttpClient c, FeedbackSubmission s) =>
        c.PostAsJsonAsync("/api/feedback", s, AppJsonContext.Default.FeedbackSubmission);

    [Fact] public async Task Valid_feedback_is_stored_trimmed()
    {
        var (c, repo) = Create();
        var r = await Send(c, Good());
        Assert.Equal(HttpStatusCode.Accepted, r.StatusCode);
        var row = Assert.Single(repo.Rows);
        Assert.Equal("bug", row.Kind);
        Assert.Equal("The JSON page loses my text when I switch tabs.", row.Message);
        Assert.Equal("me@example.com", row.Contact);
        Assert.Equal("/json", row.Page);
    }

    [Fact] public async Task Contact_is_optional()
    {
        var (c, repo) = Create();
        Assert.Equal(HttpStatusCode.Accepted, (await Send(c, Good() with { Contact = "  " })).StatusCode);
        Assert.Null(Assert.Single(repo.Rows).Contact);
    }

    [Theory]
    [InlineData("other", "A long enough message here.")]
    [InlineData("bug", "short")]
    [InlineData("feature", "")]
    [InlineData("bug", "bad \u0001 control character in the message")]
    public async Task Invalid_feedback_is_rejected(string kind, string message)
    {
        var (c, repo) = Create();
        var r = await Send(c, Good() with { Kind = kind, Message = message });
        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
        Assert.Empty(repo.Rows);
    }

    [Fact] public async Task Too_long_and_bad_metadata_are_rejected()
    {
        var (c, repo) = Create();
        Assert.Equal(HttpStatusCode.BadRequest, (await Send(c, Good() with { Message = new string('a', 2001) })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Send(c, Good() with { AppVersion = "1 2 3" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Send(c, Good() with { Page = "/../etc" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Send(c, Good() with { Contact = new string('c', 201) })).StatusCode);
        Assert.Empty(repo.Rows);
    }

    [Fact] public async Task Filled_trap_field_looks_accepted_but_stores_nothing()
    {
        var (c, repo) = Create();
        Assert.Equal(HttpStatusCode.Accepted, (await Send(c, Good(website: "http://spam.example"))).StatusCode);
        Assert.Empty(repo.Rows);
    }

    [Fact] public async Task Sends_are_rate_limited_per_hour()
    {
        var (c, repo) = Create(perHour: 2);
        Assert.Equal(HttpStatusCode.Accepted, (await Send(c, Good())).StatusCode);
        Assert.Equal(HttpStatusCode.Accepted, (await Send(c, Good())).StatusCode);
        var third = await Send(c, Good());
        Assert.Equal(HttpStatusCode.TooManyRequests, third.StatusCode);
        Assert.Equal(2, repo.Rows.Count);
    }

    [Fact] public async Task Responses_are_not_cacheable()
    {
        var (c, _) = Create();
        var r = await Send(c, Good());
        Assert.Equal("no-store", r.Headers.CacheControl?.ToString());
    }

    [Fact] public void IPv6_addresses_share_a_bucket_per_64()
    {
        var a = FeedbackEndpoint.PartitionKey(System.Net.IPAddress.Parse("2001:db8:1:2::1"));
        var b = FeedbackEndpoint.PartitionKey(System.Net.IPAddress.Parse("2001:db8:1:2:ffff::9"));
        var c = FeedbackEndpoint.PartitionKey(System.Net.IPAddress.Parse("2001:db8:1:3::1"));
        Assert.Equal(a, b);
        Assert.NotEqual(a, c);
        Assert.Equal("10.0.0.1", FeedbackEndpoint.PartitionKey(System.Net.IPAddress.Parse("::ffff:10.0.0.1")));
    }

    [Fact] public async Task Text_direction_overrides_are_rejected()
    {
        var (c, repo) = Create();
        Assert.Equal(HttpStatusCode.BadRequest, (await Send(c, Good() with { Message = "looks fine \u202E but is not" })).StatusCode);
        Assert.Empty(repo.Rows);
    }
}
