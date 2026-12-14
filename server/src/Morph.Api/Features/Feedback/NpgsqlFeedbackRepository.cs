using Dapper;
using Npgsql;

namespace Morph.Api.Features.Feedback;

[DapperAot]
public sealed class NpgsqlFeedbackRepository(NpgsqlDataSource dataSource) : IFeedbackRepository
{
    private const string InsertSql = """
        INSERT INTO feedback (kind, message, contact, app_version, page)
        VALUES (@Kind, @Message, @Contact, @AppVersion, @Page)
        """;

    public async Task AddAsync(string kind, string message, string? contact, string? appVersion, string? page, CancellationToken ct)
    {
        await using var conn = await dataSource.OpenConnectionAsync(ct);
        await conn.ExecuteAsync(InsertSql, new { Kind = kind, Message = message, Contact = contact, AppVersion = appVersion, Page = page });
    }
}
