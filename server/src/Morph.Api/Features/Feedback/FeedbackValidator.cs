using System.Text.RegularExpressions;
using Morph.Api.Features.Stats.Ingest;

namespace Morph.Api.Features.Feedback;

public static partial class FeedbackValidator
{
    public const int MinMessageLength = 10;
    public const int MaxMessageLength = 2000;
    public const int MaxContactLength = 200;

    [GeneratedRegex(@"^[A-Za-z0-9._+-]{1,32}$")] private static partial Regex VersionRx();
    [GeneratedRegex("^/[a-z0-9-]{0,32}$")] private static partial Regex PageRx();

    /// <summary>Returns the problems found, or an empty list. Text is trimmed by the caller before it is stored.</summary>
    public static List<string> Validate(FeedbackSubmission? s)
    {
        var errors = new List<string>();
        if (s is null) { errors.Add("body is required"); return errors; }
        if (s.Kind is not ("bug" or "feature")) errors.Add("kind must be bug or feature");
        var message = s.Message?.Trim() ?? "";
        if (message.Length < MinMessageLength) errors.Add($"message must be at least {MinMessageLength} characters");
        else if (message.Length > MaxMessageLength) errors.Add($"message must be at most {MaxMessageLength} characters");
        else if (HasBadControl(message)) errors.Add("message contains characters that are not allowed");
        var contact = s.Contact?.Trim();
        if (!string.IsNullOrEmpty(contact) && (contact.Length > MaxContactLength || HasBadControl(contact))) errors.Add("contact is invalid");
        if (s.AppVersion is not null && !VersionRx().IsMatch(s.AppVersion)) errors.Add("appVersion is invalid");
        if (s.Page is not null && !PageRx().IsMatch(s.Page)) errors.Add("page is invalid");
        return errors;
    }

    /// <summary>Line breaks and tabs are fine in a message; other control characters and text-direction overrides (which could make text read differently in a viewer) are not.</summary>
    private static bool HasBadControl(string text)
    {
        foreach (var c in text)
            if ((char.IsControl(c) && c is not ('\n' or '\r' or '\t')) || c is (>= '\u202A' and <= '\u202E') or (>= '\u2066' and <= '\u2069')) return true;
        return false;
    }
}
