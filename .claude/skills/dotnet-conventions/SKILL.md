---
name: dotnet-conventions
description: Conventions for the Morph .NET API in server/. Use when adding or changing endpoints, features, repositories, validation, rate limiting or tests.
---

# .NET conventions (server/)

- Minimal API on .NET 11 with Native AOT. No reflection-based features: use source-generated JSON (`JsonSerializerContext`), Dapper.AOT for data access, no runtime-compiled expressions. After a change, confirm it still builds with AOT (`dotnet publish -c Release`).
- Vertical slices: `src/Morph.Api/Features/<Feature>/<UseCase>/` holds endpoint, request/response types, validation and repository for that use case. Share code only when two slices truly need it.
- Validate every inbound request at the edge (length caps, allowed values, UUID/ISO formats) and return `ValidationProblem`. Never trust client values.
- Data: parameterized SQL only, never string-concatenated. Schema changes go through `Schema.cs` (idempotent `IF NOT EXISTS`). Never store client IP.
- Per-IP rate limiting stays on ingest endpoints; use the built-in rate limiter.
- Config via `ConnectionStrings__Morph` and environment, never committed. Don't read `deploy/.env`.
- Tests in `server/tests/Morph.Api.Tests`; cover validation, repository and rate limiting. Run `dotnet test server/Morph.slnx`. dotnet lives at `~/.dotnet/dotnet` (add to PATH if missing).
