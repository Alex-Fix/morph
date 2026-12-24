# C# sandbox

Date: 2026-12-23. Issue #205. Status: approved by the owner on 2026-12-23, all recommendations; built (see "Implementation notes"). Unverified in Safari: the owner tests it by hand. Measurements: branch `chore/csharp-spike`.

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

### Result (2026-12-23): passed in Chrome and Firefox, C# not tested in Safari's engine

| Browser (headless, Linux) | Attacks without .NET (plain JavaScript) | C# attacks | Ordinary programs |
| --- | --- | --- | --- |
| Chrome 159 | 0 requests | 0 requests | all work |
| Firefox 162 | 0 requests | 0 requests | all work |
| WebKit 27.2 (Playwright) | 0 requests | **not run**: .NET does not start on this machine | not run |

With all layers on, 74 attack runs per browser each ran to the end, without a request, without anything left in storage, and without a message to the page past the private port. With no layer on, the same attacks made 47 requests in Chrome and 42 in Firefox.

The route was real: with only the globals removed, `INTERNAL.dynamicImport`, `JSHost.ImportAsync` and `getDotnetInstance` each put a URL in the server log. In Chrome and Firefox either fix alone (the policy, or the emptied bridge with the globals removed) stops every request we tried. In WebKit the policy alone does not: a service worker registration still loads its script (seen with plain JavaScript). So we use both, plus a third.

1. **Strict policy.** The run worker's script is sent with `default-src 'none'; script-src 'wasm-unsafe-eval'` (`buildSandboxCsp`). The browser then blocks even plain JavaScript with `import()` in the worker. Two gaps: it does not cover storage (`caches`, IndexedDB), and WebKit still loads a script for `navigator.serviceWorker.register`. Removing the globals closes both (storage checked in Chrome and Firefox only).
2. **Emptied bridge.** Every `INTERNAL` entry is deleted after start, and every global that is not on a short allowlist. This holds against the attacks we know; it is not a guarantee by itself.
3. **No `import()` in the bundle.** The build replaces it in .NET's loader, so there is none left to find.

The page fetches the engine files and hands them over; results come back on a private `MessagePort`. The worker refuses to start without the strict policy, so a server that forgets the header breaks the tool instead of opening it. `ng serve` sends no such header: the build step must add it there.

**How the worker proves the policy (#276).** It fetches `data:,`, which the site's own policy allows. If that works, the strict policy is missing. If it is refused, the browser's violation report must quote exactly the strict policy. Playwright's WebKit up to 26.6 reports nothing inside a worker, and the tool did not start in Safari. When no report of any kind came within 250 ms, a weaker proof counts: the error of a refused `eval()` must quote exactly `script-src 'wasm-unsafe-eval'`, and a fetch of the worker's own script must be refused too. This shows the script rules and two blocked requests, not the whole policy text: anything looser beside them would go unnoticed, for example a `connect-src` that names another origin, and a fetch that fails for lack of a network counts as refused too. The policies this repository sends have no such additions. A browser that has reported anything within those 250 ms is judged by its reports alone. Neither this proof nor the gate has a result from Safari or from WebKit 26 and older.

Attacks, layers and how to run the test: `web/csharp/README.md`.

### Also measured
- `async Main` (`Task`, `Task<int>`, private, in a namespace) works. The runner calls the user's own `Main`, because .NET 11's generated entry point does not work on WebAssembly.
- Exception line numbers work, also after `await`, in lambdas and for inner exceptions, by mapping frames through the PDB.
- The 512 MB cap works. It is written into the .wasm file, so user code cannot lift it. One allocation that is too large gives `OutOfMemoryException`; many small ones end the runtime at about 500 MB, and output that was not sent yet is lost. So output must be streamed, and that end must read as "out of memory". The cap covers .NET memory, not JavaScript buffers made through the bridge.

### For the build
- nginx, `_headers`, `ng serve`: send the strict policy with the two worker scripts.
- .NET needs WebAssembly SIMD and exception handling in its final form (`exnref`, Safari 18.4 and later). Without either the start would hang forever; `hasWasmSimd` tests both with the modules .NET itself uses, the worker answers `no_simd`, and the page shows a "browser not supported" message.
- Text from the worker (errors, output) is user content: never into stats.

## Implementation notes (#205)
- **Page** `tools/csharp/`: the JavaScript sandbox's layout, on `core/sandbox` and the shared editor. `csharp-runner.ts` owns the workers and hands them the engine files (fetched with their hashes); `csharp-protocol.ts` checks every answer, since a program may forge them.
- **Time limit.** Loading has none. Compiling and running each get the full limit. The compiler compiles one line while loading, because the first time takes over a second.
- **Output is streamed**, so what was printed before a crash, `Environment.Exit` or the end of memory stays visible. .NET says why it ended only in its own error output; `worker/fatal.ts` reads the reason from there.
- **Program or statements** is decided from the syntax tree: a namespace, or a `Main` without statements next to it, makes a program. Statements compile as a script first (that gives the value of the last line). If that fails, they are compiled as the top-level statements of a program, which also know `using var`, `args`, extension methods, spans and ref locals. If both fail, the page shows the errors of the program, unless the code uses what only a script has. All get the usual global `using`s.
- **`/csharp/` holds two things**: the engine and the prerendered page (`csharp/index.html`). The cache rules (nginx, service worker) therefore match only `engine.json` and the hashed folder.
- **`ng serve`** cannot send a header for single files, and its asset step comes before the proxy. So the engine is not a development asset; `proxy.conf.mjs` serves it with the policy.
- **Outcome, cut output, seconds counter, scrolling to the output** work as in the Python sandbox (#208, #228), and nothing on the page moves during the first run.
- **The gate was run again** in Chrome and Firefox on the final engine, after the review fixes.
- **Reproducible build.** The same sources give the same `/csharp/<hash>/` on every machine and commit (no commit id, paths or symbols in the files), so visitors do not load an unchanged engine again.
- **Raw output.** `Console.OpenStandardOutput()` is shown too, a line at a time. `Console.OpenStandardError()` is not: .NET prints its own messages there.
- **Files in `/out`** are read past .NET, so they are handed back after `Environment.Exit` or a crash too.
- **SDK.** `web/csharp/global.json` pins the exact SDK and `packs.json` the hash of the runtime pack, which the lock files do not cover. How to move to a new version: `web/csharp/README.md`.
- **Very deep nesting** (about 20,000 brackets) crashes the compile worker. The page says that the engine stopped, and the next run starts a new one.
- **Statistics**: tool and converter `csharp`, `cs`, size, status and one of `compile_error`, `csharp_error`, `timeout`, `memory_limit`, `engine_crash`, `load_failed`, `not_supported`.

## Known limit
- **DevTools and `sourceMappingURL` (not tested).** Code that reaches `eval` could name a source map in a comment. With the developer tools open, the browser may then fetch that address itself, outside the worker and its policy. The policy has no `'unsafe-eval'`, so JavaScript `eval` fails, but a WebAssembly module can carry such an address too. It needs the visitor to run hostile code with the tools open; the gate runs without them.

## Not verified
- **C# in Safari or any WebKit.** Playwright's WebKit has WebAssembly SIMD switched off here, probably because this VM's processor has no AVX, so .NET cannot start. Only the plain JavaScript attacker ran there. The owner will test Safari by hand; until then the tool is unverified there. This is not a condition for the release (owner, 2026-12-23).
- A real host with `_headers` (Netlify, Cloudflare Pages): the gate has its own server. It does test that a worker with both policies in one header starts, which is what those hosts send. The offline test uses Angular's real service worker, but a small manifest, not the app's build.
- Other versions of the browsers, and Chrome or Firefox on phones.
- First-run time with a real network.
- Attacks we did not think of. No request seen is evidence, not proof.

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
