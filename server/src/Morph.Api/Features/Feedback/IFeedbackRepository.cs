namespace Morph.Api.Features.Feedback;

public interface IFeedbackRepository
{
    Task AddAsync(string kind, string message, string? contact, string? appVersion, string? page, CancellationToken ct);
}
