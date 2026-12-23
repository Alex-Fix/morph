# C# sandbox

Date: 2026-12-23. Issue #205. Status: approved by the owner on 2026-12-23, all recommendations. Measurements: branch `chore/csharp-spike`.

## What it is
`/csharp` compiles and runs a C# snippet in the tab, laid out like the Python and JavaScript sandboxes (editor, Run, Stop, time limit, examples, input, files, output). Nothing is stored or uploaded.

## How
- .NET 11 as WebAssembly plus Roslyn, self-hosted under `/csharp/<hash>/`. No new CSP origin.
- A long-lived compile worker (never runs user code) and a fresh run worker per run, with a spare. Stop ends the worker.
- Measured in a VM: 8.1 MB download, 20.5 MB stored, first run 2.6 s without network time, next runs 0.24-0.38 s, tab memory up to 340 MB.
- Not available: network, NuGet, `#r`/`#load`, threads, `unsafe`, non-invariant cultures.
- The web CI job and `web/Dockerfile` need the .NET 11 SDK; the dev site needs a `build:csharp` step.
- Rejected: one shared worker (state leaks between runs), compiling on the server (code would leave the device).

## Gate before any UI work
C# can reach the runtime's JavaScript bridge by reflection, probably including `INTERNAL.dynamicImport` (untested). It could put content into a request to our own server. Try: delete unneeded `INTERNAL` entries, and give the run worker a stricter CSP. Pass: attack code causes no request. If neither fix works, stop.

## Not verified
Phones, Safari, Firefox, offline, real network timing, `async Main`, exception line numbers, the memory cap.

## Decisions (all approved: yes)
1. Build at about 8 MB download?
2. Two workers?
3. Stricter CSP for the run worker, if .NET starts with it?
4. Memory limit of 512 MB per run?
5. .NET SDK in the web CI and image build (instead of committing binaries)?
6. Invariant culture only in version 1?
7. Files in `/data` and `/out`, like the other sandboxes?
8. `.cs`/`.csx` opened on the home page go here, never run automatically?
9. C# highlighting from `@codemirror/legacy-modes` (about 8 kB)?
