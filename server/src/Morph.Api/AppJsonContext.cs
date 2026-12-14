using System.Text.Json.Serialization;
using Morph.Api.Features.Feedback;
using Morph.Api.Features.Stats.Ingest;

namespace Morph.Api;

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
[JsonSerializable(typeof(StatsBatch))]
[JsonSerializable(typeof(AcceptedResponse))]
[JsonSerializable(typeof(ErrorResponse))]
[JsonSerializable(typeof(FeedbackSubmission))]
[JsonSerializable(typeof(FeedbackAccepted))]
public partial class AppJsonContext : JsonSerializerContext;
