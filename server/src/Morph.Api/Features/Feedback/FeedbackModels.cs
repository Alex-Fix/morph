namespace Morph.Api.Features.Feedback;

/// <summary>What the feedback form sends. <c>Website</c> is a hidden trap field that people leave empty and simple bots fill in.</summary>
public sealed record FeedbackSubmission(string? Kind, string? Message, string? Contact, string? AppVersion, string? Page, string? Website);

public sealed record FeedbackAccepted(bool Received);
