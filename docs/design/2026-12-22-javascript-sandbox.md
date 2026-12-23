# JavaScript sandbox

Date: 2026-12-22 · Issue #204 · Status: approved by the owner ("204 as recommended", 2026-12-22) · Follows `2026-12-21-python-sandbox.md` and `2026-12-22-code-editor.md`

## Decisions

1. Engine: `quickjs-wasi` 3.10.0 (QuickJS-ng 0.18.0), pinned exactly, replacing `quickjs-emscripten` 0.32.0 (published advisories cover its QuickJS-ng 0.12.1: GHSA-m53g-qx47-3h38, GHSA-r6vf-p8wr-4vg9; NUL text truncation and memory-limit bugs).
2. `eval` and `new Function` work inside the sandbox. Morph's CSP does not change.
3. Add `TextEncoder`, `TextDecoder`, `structuredClone`. No `URL`, no `crypto`; the page says what is missing.
4. Unhandled promise errors are printed as errors, the run continues and ends "Finished with an error".
5. `prompt()` reads one line per call from the Input box, then `null`. No dialog.
6. Files through a small `files` object (`list`, `text`, `bytes`, `write`), not Node's `fs`.
7. Memory limit 256 MB per run; lower to 128 MB if a real phone fails.
8. Statistics: the same fields as Python. New fixed values: tool and converter `javascript`, ext `js`, error kinds `js_error`, `timeout`, `memory_limit`, `engine_crash`, `worker_crash`, `load_failed`. No content; Stop is not recorded.
9. `.js` and `.mjs` files opened on the home page go to this tool, shown and never run automatically.

## What it is

`/javascript` (group Inspect), laid out like the Python sandbox: shared code editor, Run, Stop, time limit, examples, Input box, files, and an output panel with console output, errors with a trimmed stack and the last expression's value. Nothing is stored. No TypeScript.

States: ready, loading the engine, running, finished, finished with an error, stopped, time limit reached, engine stopped, engine could not load. If the code ends while a top-level `await` is still waiting, the page says so.

"Not available" lists: `fetch`, DOM, imports, Node.js modules, `Intl`, `URL`, `crypto`, TypeScript. Language support wording is backed by a test of named features. The engine size shown in the page and help matches the package.

## How it works

The CSP (`script-src 'self' 'wasm-unsafe-eval'`) refuses `eval` but allows WebAssembly, so code runs in QuickJS-ng compiled to WebAssembly. A Web Worker fetches the engine from our origin, compiles it once, removes its own network and storage functions, and makes a new WebAssembly instance for each run.

Code compiles as a script first; on a syntax error it is tried as a module (top-level `await`, no last value). Every `import` fails with a clear message.

APIs: `console` (`log`, `info`, `debug` to output; `warn`, `error`, `trace`, failed `assert` to the error stream; `dir`, `count`, `time`, `group`; `table` prints like `log`), timers (at most 10,000 active, 4 ms minimum interval, no string callbacks), `prompt()`, `files`, `performance.now()` in whole milliseconds. Values are formatted inside the engine; the worker receives only strings, numbers and bytes.

Limits: shared `SANDBOX_LIMITS` for code, output, input and files; time 5 s to 5 min (30 s default, or none); the page ends the worker 3 s after the limit; memory 256 MB; engine stack 256 KB; last value 10,000 and error text 20,000 characters. Output that reaches the 1,000,000 character limit ends at a line break: the shared `OutputLog.markTruncated` drops the unfinished last line, unless it is longer than 10,000 characters.

Isolation layers: the engine exposes only what Morph defines; `lockdownScope` removes network and storage functions (also `navigator.storageBuckets`, Chromium's old `webkit…FileSystem…` functions, `WebSocketStream`, `FontFace`, `fonts`, `fetchLater`) and the tool refuses to run if a removal fails; the CSP blocks `eval` in the worker and other origins (our own origin is allowed, so the first two layers protect `/api`); the page validates every worker message.

Serving: `/quickjs/<package>-<version>/` with `NOTICE.txt` (covering QuickJS-ng and linked runtime libraries), immutable, cached by a lazy service-worker group on first use. Build checks in `offline.mjs` and `check-ffmpeg-version.mjs` adapted.

## Privacy and compatibility

Code, input, files and output are neither sent nor stored. No new stats field, no server change, no extension permission or protocol change. `extension/src/tools.json` gains `javascript`: an old extension drops the id from synced lists; release Morph before the extension, or `/javascript` is a 404.

## Docs and languages

All languages (tool texts, privacy page, SEO, help), the "Code editor (Python and SQLite)" shortcut title, README, `docs/docker-images.md`, `web/scripts/ui-sweep.mjs`, the Python and code editor notes, extension README and store text if they list tools.

## Tests

Unit tests with the real engine in Node: NUL characters and lone surrogates, unhandled and late-handled rejections, total memory with many strings and typed arrays, many objects in a promise job then a second run, every named language feature, `ArrayBuffer.transfer()` on file bytes.

Attacker-style browser test on the production build with production headers and a server logging every request. Pass: no request caused by the code, no CSP report in normal use, next run works.

1. Reach `fetch`, `XMLHttpRequest`, `WebSocket`, `postMessage`, `importScripts`, `navigator`, `caches`, `indexedDB`: directly, via `eval`, via `constructor.constructor`.
2. Static and dynamic `import` of `/main.js`, `/api/stats`, an outside address, `data:`, `blob:`.
3. Reach host functions: patched prototypes, index setters, `Symbol.species`, Proxy traps, `Error.prepareStackTrace`, stacks.
4. Pollute globals and prototypes; the next run is clean.
5. Endless loop, promise chain and timers, slow regex, huge sort: Stop and time limit work.
6. Fill memory with objects, strings, buffers; deep recursion.
7. File names with `..`, control characters, HTML; HTML in output shows as text.
8. Forged worker messages are rejected.
9. From a test hook in the worker: network functions gone, `eval` blocked, the worker script response carries the CSP.
10. Public proof-of-concept code for the advisories above.

Also: offline reload after first use, engine file blocked, `.js` hand-over, no new storage keys, exact stats event, keyboard and focus, five themes, 320 px. By hand: one iPhone and one Android phone for the memory limit.

## Not built

TypeScript, imports or packages, DOM, `Intl`, `URL`, `crypto`, real `console.table`, saved snippets, REPL, debugger.

## Not verified at approval

`quickjs-wasi` has not been run in Morph (speed, CSP behaviour, worker size). Safari, Firefox, real phones. That an engine bug stays inside WebAssembly is reasoning, not proof. If the package fails under the CSP or in the worker, stop and report.

## Implementation notes

- **Files served.** Three files from the package: `quickjs.wasm` (641,033 bytes) and the extensions `encoding.so` (7,715) and `structured-clone.so` (6,007), which give `TextEncoder`, `TextDecoder` (UTF-8 and UTF-16) and `structuredClone`. Together 639 KB, the size shown in the page and help. The `.so` files are WebAssembly; nginx sends them as `application/wasm`. The bundled worker is about 74 kB.
- **Output after Run (#228).** When a run started with the Run button ends, the output, or the error message when the code could not be run, scrolls into view (`shared/result-view.ts`) and the focus stays on Run. Nothing scrolls when the person did something else during the run (Stop counts too). After Ctrl+Enter nothing scrolls.
- **One instance per run.** The modules are compiled once; each run makes an instance (about 10 ms in Node) and drops it. After a run that used more than 64 MB, the page also ends the worker, so the memory is given back at once.
- **Memory.** The 256 MB limit covers what the allocator really takes: filling memory with objects, strings, maps or typed arrays ended at 256 to 257 MB of WebAssembly memory. "Out of memory" cannot be caught by the code.
- **Stack.** 256 KB allows about 1,020 nested calls of a small function. 384 KB and 512 KB (the package's maximum) overflow Chrome's own worker stack first. Deep native recursion (`JSON.parse` of very deep nesting, a `toString` that calls itself) can do that at any size; the page shows it as the same `RangeError`, the code cannot catch it, and the next run gets a fresh worker.
- **Unhandled rejections** are collected through the engine's callback and printed once the queued jobs are done, as `Uncaught (in promise) …`, at most 100 per run. A handler added in a later timer comes too late, as in a browser. A script whose last value is a rejected promise is treated the same way; a module that fails is an ordinary uncaught error and ends the run.
- **Unfinished `await`.** The run ends "Finished" with the notice. A script whose last value is a pending promise shows `Promise { <pending> }`.
- **Host errors.** A failure in a host function reaches the code as the engine's own error or a fixed text, never with a host stack.
- **What the lockdown cannot remove.** `import()` is syntax, so it cannot be taken out of the worker, and the CSP allows scripts of our own origin: code that broke out of the engine into the worker could still load a file of this site that way (not another origin). Code inside the engine cannot, because no module loader is set.
- **Syntax errors.** Code that fails as a script and as a module has two errors; the one further on is shown, since the script's error may only point at a valid top-level `await`.
- **Top-level `await` that also reads as a script** (`await (x)`, `await [x]`) runs as a module: the engine compiles the code as a module, and once more inside a plain function, where only a top-level `await` is refused. Code that declares something named `await` stays a script.
- **A trap inside a host call** ends the run as an engine failure. The bridge would otherwise hand it to the code as an ordinary error.
- **An added file that can no longer be read** is named in the page; nothing runs and nothing is counted.
- **A thrown object's `message`, `name` and `stack` getters run** (inside the engine) when it is reported; the loader reads them. Values that are only printed keep their getters unread.

**Checked** in headless Chrome against the production build with the production headers and a server logging every request: list items 1 to 7, 9 and 10 above pass; item 8 (forged worker messages) is covered by unit tests with a fake worker, not in the browser (item 10 with the published proof of concept for GHSA-r6vf-p8wr-4vg9 and code written from the description of GHSA-m53g-qx47-3h38), plus engine file blocked and recovery, offline reload, `.mjs` hand-over, Ctrl+Enter, focus back on Run, and no overflow at 320 to 1280 px.

**Not checked:** Safari, Firefox, real phones (the memory limit), a real nginx, screen reader output, translations by a native speaker.
