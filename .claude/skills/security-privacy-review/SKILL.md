---
name: security-privacy-review
description: Security and privacy checklist for Morph. Use before committing or opening a PR that touches the stats pipeline, the API, file handling, service worker, dependencies or deploy config.
---

# Security and privacy review

Morph's promise: files are processed on the user's device and never uploaded. Check:

1. **Privacy of stats**: events carry only eventId, installId, time, tool, converter, extensions, size, status, sanitized and truncated error, app version, time zone, locale. No file names, content, paths or free text from the user. No IP stored server-side.
2. **No network for content**: tools must not `fetch`/XHR/beacon user data anywhere. The only outbound call is `POST /api/stats`.
3. **API**: input validation and size limits, parameterized SQL, rate limiting, no verbose error leakage, CORS limited to the app origin, no secrets in logs.
4. **Web**: no `innerHTML`/`bypassSecurityTrust*` with user data; object URLs are revoked; workers don't import remote scripts; third-party wasm/JS is bundled from our own origin.
5. **Dependencies**: `npm audit --omit=dev` and `dotnet list package --vulnerable`; justify any new dependency and note its license.
6. **Secrets**: no tokens, passwords or `.env` content in commits, docs, CI files or chat. `deploy/.env` stays gitignored.
7. **CI/deploy**: workflows use least-privilege `permissions`, pinned major action versions, no secrets echoed.

Report findings by severity with file and line, and say what was not checked.
