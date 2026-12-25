# Python sandbox

Date: 2026-12-21 · Status: implemented (issue #182)

## What it does

`/python` (group Inspect) runs a Python snippet in the browser tab:

- an editor: the shared code editor (`core/code-editor/`, CodeMirror 6, see `2026-12-22-code-editor.md`) with Python highlighting and line numbers; Tab indents and Esc then Tab (or Ctrl+M) leaves, by the owner's decision of 2026-12-22, which replaces the earlier "Tab is not intercepted" rule; a remembered "Plain text box" switch and the fallback give a plain `<textarea>` where Tab moves on; the traceback in the output is highlighted; **Run** (Ctrl/Cmd+Enter in the editor or the input box), **Stop**, a **time limit** (5 s, 10 s, 30 s (default), 1 min, 5 min, no limit), an **Example** menu (hello, Fibonacci, math and statistics, strings, dates, JSON, regex, sorting, a class, generators, `input()`, files);
- an output panel: stdout and stderr in order (stderr in the error colour), the traceback of an uncaught error, the value of a last expression (like a REPL, unless `None`), a note when a module is missing ("The module "numpy" is not available in this sandbox"), and the exit code of `sys.exit()`;
- **Input (stdin)**: a text box whose lines answer `input()`, one per call; after the last line `input()` raises `EOFError`;
- **Files**: files added with "Add files" appear in `/data` (in memory); files the code writes to `/out` are offered as downloads after the run;
- Clear output, Copy output, Download output as `python-output.txt` (output, then the traceback);
- a status line that is always in the page (`role="status"`, polite): "Loading Python… 40%", "Running…", "Finished in 0.12 s.", "Finished with an error…", "Stopped.", "Stopped: the time limit of 30 s was reached."; the output is `role="log"` with `aria-live="off"` (a screen reader reads it on demand, the status announces the end); focus moves to Stop when Run was pressed with the mouse or keyboard on the button, and back to Run when the run ends, while the output, or the error message when the code could not be run, scrolls into view (`shared/result-view.ts`), unless the person did something else meanwhile; a run started with Ctrl+Enter keeps focus in the editor;
- a clear note above the editor that this is the browser tab's sandbox, and a note before the first load that the runtime is about 13 MB and that only the standard library is included;
- `.py` files opened from the home page or "Open with" go into the editor (`file-handoff.ts`, text hand-over, up to 200 KB).

Nothing is stored: the code, the input and the output are never written to `localStorage` or anywhere else, and the privacy page says so. A page reload starts with the "Hello" example.

## Engine decisions

**Pyodide 314.0.8** (Python 3.14.2, Emscripten 5.0.3), the newest release on the npm `latest` tag. Pyodide changed its numbering after 0.29 (0.29.5 and 0.27.8 are the maintenance lines, `314.x` is the line that follows CPython 3.14), and 314.0.8 is the current stable release; the 0.29 line would have been Python 3.13. The npm package `pyodide` is pinned exactly (`"pyodide": "314.0.8"`), used for **copying the assets** (like `pdfjs-dist` fonts, `jq-wasm`, `onnxruntime-web`), for **types** (`import type { PyodideInterface }`), and by the engine test in Node. The app never imports it at run time: the worker does `import()` of `/pyodide/<version>/pyodide.mjs` from our own origin.

**Licences.** Pyodide is MPL-2.0 (checked in the npm package's `package.json` and the `LICENSE` of the 314.0.8 tag). The npm package has no licence file, so `src/pyodide/NOTICE.txt` carries the full MPL-2.0 text, the source locations (github.com/pyodide/pyodide tag 314.0.8, github.com/python/cpython tag v3.14.2) and the licences of what is linked into the wasm: CPython and the standard library (PSF-2.0), the Emscripten runtime (MIT / University of Illinois-NCSA), zlib, bzip2, xz (public domain), Zstandard (BSD-3-Clause), expat (MIT), libmpdec (BSD-2-Clause), libffi (MIT). The library list comes from the strings in `pyodide.asm.wasm` and Pyodide's build recipes; it is a good-faith list, not a legal audit. `angular.json` copies `NOTICE.txt` into the same folder as the files, and the page links to it ("Licences and source"). MPL-2.0 is file-level: it covers the unmodified Pyodide files, which Morph loads as a separate program in a worker; the rest of the app keeps its own licence. The files are copied byte for byte (no patching, no minifying), so the "source" of the covered files is the upstream tag. **No packages are bundled**, so there are no further package licences. `pyodide-lock.json` lists 357 packages, but none of their files are served and nothing can install them (see below).

**Served files** (folder `/pyodide/314.0.8/`, copied by `angular.json` in the build and development configurations):

| File | Size |
| --- | --- |
| `pyodide.asm.wasm` | 9.6 MB |
| `python_stdlib.zip` | 2.5 MB |
| `pyodide.asm.mjs` | 1.25 MB |
| `pyodide-lock.json` | 119 KB |
| `pyodide.mjs` | 18 KB |
| `NOTICE.txt` | 19 KB |

13.6 MB on disk. nginx gzips `.wasm`, `.mjs` and `.json` (not `.zip`), so the first load is about 7 MB over the wire. The page code is small: the lazy page chunk is 33 kB (11 kB gzipped) and the worker 11 kB. Nothing of this loads until the tool is opened, and the runtime itself loads when Run is first pressed.

**Core only.** numpy (about 7 MB) and the other wasm packages are left out: they are large, each has its own licence, and shipping them would need a package index and an install path, which is exactly what the sandbox must not have. An import of a missing package gives the normal `ModuleNotFoundError`, and the page adds the note "not available in this sandbox". Pure-Python wheels were not added either; this can be revisited with an allow-list of wheel files served from `/pyodide/<version>/packages/` and a lock file with only those.

**Offline and caching.** `ngsw-config.json` has a lazy group `pyodide` (`/pyodide/**`), so the files are cached the first time they are fetched and the tool works offline afterwards (verified, see below). `scripts/offline.mjs` lists the folder in `offline.json` (the "Offline use" page sizes include it), fails the build when a needed file is missing, when the group is not lazy or when the files are also prefetched, and refuses package files (`.whl`, `.so`, `packages/`). nginx serves `/pyodide/` as `immutable` with `text/javascript` for `.mjs` (a module script needs a JavaScript type whatever `mime.types` says), `application/wasm`, `application/json`, `application/zip` and `text/plain`. `scripts/check-ffmpeg-version.mjs` (`npm run check:assets`) fails when `PYODIDE_VERSION`, the `angular.json` folder or `NOTICE.txt` drift from the installed package, or when the dependency is not an exact version.

**CSP is unchanged.** `script-src 'self' 'wasm-unsafe-eval'` was already there (ffmpeg), `worker-src 'self' blob:` covers the worker, `connect-src 'self' blob: data:` covers the file fetches. Pyodide starts and runs under this policy without `'unsafe-eval'` (checked in Chrome with the production headers).

**Progress.** Pyodide gives no download progress, so the worker first reads the five files once with `fetch` and counts the bytes (an exact size table in `python-assets.ts`, checked against the package by a spec); the second read by `loadPyodide` comes from the browser or service worker cache. The page shows a progress bar and "Loading Python… n%".

## How the sandbox works, and what it guarantees

One Web Worker holds the loaded interpreter between runs. Each run gets:

1. a **new namespace** (a new `dict` with `__name__ == '__main__'`; the runner parses the code with `ast`, runs the statements with `exec`, evaluates a trailing expression with `eval`);
2. its own stdin (`pyodide.setStdin`) and its own stdout and stderr writers;
3. a **reset** before and after the run (below).

**Where the runner lives.** The runner is one Python function (`_boot` in `python-scripts.ts`) run in a private namespace, not in `__main__`. It returns three functions that only the engine in the worker holds; the real `__import__`, the blocked-module list and all snapshots are closure variables. The `__import__` that user code can see is a fresh copy of the guard function with an **empty globals dict**, so `builtins.__import__.__globals__` shows nothing and `_real_import` / `_BLOCKED` do not exist as names. A new copy is installed for every run.

**What is reset per run** (snapshots are taken once at load; `restore()` runs before the code and again after it):

- `builtins.__dict__`: entries that were replaced or deleted are put back, added ones removed (so a patched `print` or `open` does not survive);
- the dictionaries of `sys`, `os`, `os.path`, `json` (with `decoder` and `encoder`), `io`, `traceback`, `linecache`, `shutil`, `ast` and `types`: replaced or deleted entries are put back, added ones removed (so a patched `json.dumps` or `os.listdir` does not survive); `sys.stdout`, `sys.stderr` and `sys.stdin` are checked against the streams the engine gave to the run and put back;
- `sys.modules`: new modules removed, replaced or deleted entries restored; `sys.path`, `sys.meta_path`, `sys.path_hooks`, `os.environ` restored; the working directory, trace and profile hooks, the garbage collector switch and the recursion limit reset;
- `/data`, `/out`, `/tmp` and the home folder emptied; new entries in `/`, `/lib` and the folders of `sys.path` removed.

**Detect and restart.** When the reset has to undo something that only tampering explains (the installed `__import__` is not the guard, builtins or the core modules `sys`, `os`, `json`, `io` changed, `sys.modules` entries of those were replaced, `meta_path` or `path_hooks` changed, the standard streams were swapped, anything new appeared in `/` or `/lib`, an existing file there changed size or time), the result carries `restart: true` and the page terminates the worker; the next run starts a fresh one (about 2 s longer, nothing alarming is shown). Importing a submodule (`import json.tool`) is normal and does not count. A reset that throws also counts. State that lives inside other modules (for example `random.seed`, a class attribute of a loaded stdlib module) is **not** snapshotted and stays until the worker is replaced; **Stop** and the **time limit** terminate the worker (`WorkerToolRunner` abort), which discards the whole interpreter (the page says "Stopped."; the next run starts a fresh one, about 1.8 s from the cache). The time limit starts when the code starts, not while the runtime loads.

**Engine failures.** Any failure of the engine that is not a Python error in the code (a fatal error of the runtime, a `RangeError` from deep recursion, out of memory, `unreachable`) is reported as "The Python engine stopped. The next run starts a fresh one."; the page terminates the worker, so the next run starts clean and Run and Stop return to their idle state. `loadPackage` and `loadPackagesFromImports` are replaced with configurable properties, because the runtime's own fatal-error handler redefines them and failed (and repeated its message) when they were not. To make the usual crashes Python exceptions: `sys.setrecursionlimit` is wrapped so values above 5000 are clamped (a deeper limit overflows the WebAssembly stack and kills the engine), and `ctypes` / `_ctypes` are on the blocked-import list.

**The guard is advisory.** The refused imports, the empty-globals `__import__`, the restore and the restart make mistakes and casual tampering harmless and keep one run from changing the next; they do not stop determined code from reaching internals (`gc`, `sys._getframe`, `importlib.import_module('js')`, ctypes through other routes). **The Content-Security-Policy is the hard boundary**, together with the worker's stripped scope.

**Network, in three layers** (the code runs in a worker and the page never gives it the network):

1. **No bridge to the global scope.** Pyodide builds the Python `js` module on an object given at start (`jsglobals`). It gets a small frozen object with `Math`, `Date`, `JSON`, `Number`, `String`, `Array`, `BigInt`, `Intl`, timers, `queueMicrotask` and `performance`, not `globalThis`. `js.fetch`, `js.XMLHttpRequest`, `js.WebSocket`, `js.postMessage`, `js.self` do not exist (checked from Python in the browser). `pyodide_js.loadPackage` and `loadPackagesFromImports` are replaced with functions that throw, and `packageBaseUrl` points at a folder that does not exist.
2. **The worker scope is stripped after loading.** Once Pyodide has fetched its files, `lockdownScope(self)` deletes (from the instance and from every level of its prototype chain) `fetch`, `XMLHttpRequest`, `WebSocket`, `WebTransport`, `EventSource`, `importScripts`, `Worker`, `SharedWorker`, `BroadcastChannel`, `RTCPeerConnection`, `indexedDB` and `caches` (shadowed with `undefined` where they live on a prototype), and `sendBeacon`, `storage`, `locks` and similar members of `navigator`. A real-browser check confirms `typeof` of each is `undefined` in the worker. This also covers same-origin requests, which the CSP allows. Python itself has no sockets in the browser build: `urllib.request.urlopen` and `socket.create_connection` fail with "Host is unreachable", and the server saw no request from any attempt.
3. **The Content-Security-Policy is the hard backstop.** `connect-src 'self' blob: data:` blocks other origins even if code found a way to `fetch`, and `script-src` without `'unsafe-eval'` stops `eval` and `new Function`, which closes the usual route from a leaked JavaScript object back to the global scope.

On top of that, the Python-side `__import__` refuses `js`, `pyodide_js`, `pyodide`, `_pyodide`, `_pyodide_core`, `micropip` and `pyodide_http` when the code itself imports them (the importer is the `__main__` namespace; Pyodide's own modules import each other normally). This gives a clear error message and keeps the examples honest; it is **not a security boundary** (`importlib.import_module('js')` still returns the small `js` object, `gc` can find internals).

**What it does not guarantee.** It is the browser's sandbox for one tab and one origin, not a hardened jail:

- code can use a processor core until Stop, the time limit or the tab ends it (there is no CPU quota; `time.sleep` also blocks the worker; the page itself stays responsive because the work is in a worker);
- memory is limited only by WebAssembly and the browser: a single allocation of 2 GB or more raises `OverflowError`/`MemoryError`, a program that allocates in pieces can fill the tab's memory and crash the worker (reported, next run recovers) or, in the worst case, the tab;
- a bug in Pyodide, CPython or the browser's wasm engine is outside what this page can defend against; keep the browser up to date;
- the code can read what the page gives it (the files you add, the input box) and nothing else from the page or the site; it cannot read cookies, `localStorage`, IndexedDB or the Cache Storage, which are not reachable from the worker's restricted scope. It does run on this origin, so the CSP and the scope removal above are what keep it from the site's own endpoints;
- `asyncio.run` and top-level `await` are not supported by this runner (stack switching depends on the browser), and `input()` does not wait for typing: it reads the box;
- the output of the code is shown as plain text (never as HTML).

## Limits

| Limit | Value |
| --- | --- |
| Source code | 200 KB (checked on the page and in the worker) |
| Output | 1,000,000 characters, then dropped with a notice; 5000 segments (a program alternating stdout and stderr cannot make the page slow) |
| Stdin text | 100,000 characters (an alert says so; Run stays off until it is shorter) |
| Files added | 20 files, 16 MB each, 32 MB together; names are cleaned (no folders, no `..`, no leading dots, no control characters, 100 characters, made unique) |
| Files handed back from `/out` | 20 files, 16 MB each, 32 MB together; more, and files whose name cannot be read back (a lone surrogate), are skipped individually and counted; the page says so |
| Last expression value | 10,000 characters |
| Traceback shown | 20,000 characters |
| Time | 5 s, 10 s, 30 s (default), 1 min, 5 min or none; Stop always works |

**Streaming.** Output goes from the worker in batches: the first writes in a 50 ms window are posted at once (so the last line before a hang or an infinite loop is not lost when Stop is pressed), after 40 writes in the window the rest waits for the window to end or for 16 KB. The page applies at most one redraw per animation frame and keeps the view at the bottom unless the visitor scrolled up. Everything that arrives from the worker is checked for its shape and cut to the output limit (`parseWorkerEvent`).

**Cut output and outcome.** When the worker reports that it dropped text, the page removes the unfinished last line (unless it is longer than 10,000 characters) and the status line says that the output was cut. The outcome is repeated in a word or two in the Output header (✓ Done, ✗ Failed, ■ Stopped or Time limit), hidden from screen readers because the status line already announces it. While code runs, the seconds are counted next to the status. Buttons that cannot be used now are `aria-disabled`, like in the JavaScript sandbox, so they look off and keep the focus.

**Tracebacks.** The runner script's own frames and Pyodide's internal frames are cut out (`trimTraceback`); the visitor sees `File "<main>", line 3, in <module>` with the source lines of their code (registered with `linecache`), then the error.

## Privacy

Code, input, file names, file contents and output never leave the device and are not stored. The usage event (`StatsService`) carries tool `python`, converter `python`, extension `py`, the size of the source in bytes and the status. Failures carry only a kind: `python_error` (the code raised), `timeout` (the time limit ended it), `engine_crash`, `worker_crash`, `load_failed`; never the traceback or a module name, which can contain the visitor's names. Pressing Stop is the visitor's own choice and is not recorded.

## Files (`src/app/tools/python/`)

Pure (no Angular, no DOM): `python-model.ts` (the shared limits plus Python's own, result types), `python-errors.ts` (traceback trimming, missing module, clipping), `python-examples.ts`, `python-lockdown.ts` (the `js` object, package loading), `python-scripts.ts` (the Python runner as text), `python-assets.ts` (version, folder, file sizes). Engine and protocol: `python-engine.ts` (given a loaded Pyodide, so tests can supply the Node build), `python-job.ts`, `python.worker.ts`, `python-runner.ts`. UI: `python-page.*`. Registered in `tool-registry.ts`, `app.routes.ts` (lazy), palette aliases, help data (with a sample), `file-handoff.ts` (`.py`), the privacy page, `ui-sweep.mjs`, the README and `docs/docker-images.md`; texts in all 8 languages (`core/i18n/lang/*/tools/python.ts`, `privacy.ts`) and the SEO files.

**Shared sandbox code (`src/app/core/sandbox/`).** The parts a second sandbox (JavaScript, C#) needs moved out of the tool in a refactor without behaviour change, since tools do not import from each other: `sandbox-model.ts` (`SANDBOX_LIMITS`: code, stdin, output and file limits; the `Stream`, `OutputEvent`, `PhaseEvent`, `DataFile` and `OutFile` types; `utf8Length`), `sandbox-output.ts` (`OutputBatcher`, `OutputLog`, `parseWorkerEvent`), `time-limit.ts`, `stdin.ts`, `sandbox-files.ts` (`dataFileName`, `acceptDataFiles`), `sandbox-format.ts` and `scope-lockdown.ts` (`lockdownScope`, which strips network and storage globals from a worker scope, plus extra names a sandbox passes in). The JavaScript sandbox (`2026-12-22-javascript-sandbox.md`) uses all of them. Each has its spec next to it. Pyodide-specific code (assets, engine, runner script, tracebacks, examples, `safeGlobals`, `blockPackageLoading`) stays in `tools/python/`. The `TIME_LIMITS` labels are still translated in `core/i18n/lang/*/tools/python.ts`.

## Verified and not verified

- Unit tests (`python-logic.spec.ts`, `python-assets.spec.ts`, `python-i18n.spec.ts`, and the specs in `core/sandbox/`): time limit parsing, stdin lines, batching and capping of output, the page's log, trimming of tracebacks, missing-module detection, file names and limits, example sanity (non-empty, unique, allowed imports, balanced brackets), scope stripping against test doubles, version agreement of `package.json`, `python-assets.ts`, the installed package, the file sizes and `angular.json`, and that every dynamic text exists in all 8 languages.
- `python-engine.spec.ts` runs the real Pyodide (the Node build of the same package) through the engine: print, last expression, stderr, tracebacks, syntax errors, `input()` and `EOFError`, `sys.exit`, fresh namespaces, forgotten modules, missing packages, blocked imports, no `urllib`, `/data` and `/out`, the output cap, batching of a 20,000-line loop, the size limit, and all 12 examples. It skips with a reason when Pyodide cannot load.
- In headless Chrome against the production build served with the production CSP: print and last expression, a warm second run (about 70 ms), an exception, stdin, a missing package, the network attempts (`import js`, `from js import fetch`, `__import__`, `importlib`, `pyodide_js.loadPackage`, `urllib` to the same origin and to an external address, `socket`: all fail, and the server logged no request from them), Stop on `while True: pass` after printing (the text before the loop was already shown; the loop ended in about 50 ms), the next run on a fresh interpreter, the 5 s time limit (5.07 s), a 200,000-line print loop (output cut at 1,000,000 characters), `/data` and `/out`, no console error or CSP violation, no network or storage global left in the worker, and a **reload while offline** with the runtime read from the service worker cache.
- Not verified: Safari and Firefox (Chrome only; Pyodide supports them), mobile browsers, memory exhaustion in the browser (only the Node behaviour of a 2 GB allocation was checked), a real nginx (the static test server mimicked its headers and types; the `types` block in `default.conf.template` was not run through nginx here), screen reader output, and `asyncio`/`await` in the browser.

## Not done

Packages (numpy, pandas, pure wheels), saving snippets, a REPL mode with history, interrupting with `KeyboardInterrupt` (needs `SharedArrayBuffer` and cross-origin isolation, which the CSP and `COOP: same-origin` could allow later; the pages are isolated since #286, but this is still not built), a CPU or memory quota.
