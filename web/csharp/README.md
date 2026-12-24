# C# sandbox engine and its gate

The .NET hosts and workers of the C# sandbox (design note: `docs/design/2026-12-23-csharp-sandbox.md`), and the attack test that decides whether user code can make a request. The page is `web/src/app/tools/csharp/`; `npm run build:csharp` builds what it loads.

- `compiler/`, `runner/`: the two browser-wasm hosts (Roslyn; and the one that runs a program). `bcl-roots.props`: the .NET libraries kept whole for user code.
- `worker/`: `engine.ts` starts the bundled runtime from files the page hands over, `seal.ts` closes the worker, `run.worker.ts` and `compile.worker.ts` use both.
- `scripts/build.mjs`: publishes the hosts, limits the WebAssembly memory to 512 MB (in the module itself), bundles the workers without any `import()`. Output in `out/site/` (what the site serves under `/csharp/`) and, with `--gate`, `out/dist/`. `--if-needed` skips the work when no input changed.
- `NOTICE.txt`: the licence texts served next to the engine.
- `gate/`: the test. `Attack.cs` (C# with the whole interop library), `Reflection.cs` (reflection only, against the files that ship), `js-attacks.ts` (plain JavaScript in the worker), `cases.mjs` (ordinary programs; the page's examples run too), `server.mjs` (production headers, logs everything), `gate.mjs` (runs it all).

```
export DOTNET_ROOT=$HOME/.dotnet PATH=$HOME/.dotnet:$HOME/.local/node/bin:$PATH
cd web && npm ci
node csharp/scripts/build.mjs --gate     # 1 to 2 minutes; --skip-publish after a change to the workers only
node csharp/gate/gate.mjs [port]         # about 10 minutes; uses port and port + 1 (4342, 4343); DETAIL=1 prints every attack
BROWSER=firefox node csharp/gate/gate.mjs   # or webkit, when installed with playwright-core
```

Exit code 0: passed. 1: failed. 2: incomplete, .NET could not start in this browser and only the plain JavaScript attacker ran. WebKit gives 2 on a processor without AVX, because it then has no WebAssembly SIMD, and in versions before 18.4, which lack the exception handling .NET needs.

It needs about 2 GB of free memory. If the browser is killed ("Target crashed"), free some or set `JOBS=2` (attacks at the same time, normally 4).

## A new .NET version

The SDK is pinned exactly (`global.json` here), because its lock files name the packs of that SDK: a newer patch would fail with NU1004. To move on: change `global.json`, the SDK tag in `web/Dockerfile`, restore without locked mode (`dotnet restore csharp/compiler --force-evaluate`, the same for `runner`), put the new version and SHA-512 of the runtime pack into `packs.json` (the build prints the hash; compare it with nuget.org), then run the gate. The server keeps its own, floating SDK (`global.json` at the root).

Run it again after every change of the .NET version, of `worker/`, or of the policy.

The layers, each tested alone and together: the worker's own Content-Security-Policy (`buildSandboxCsp`), removed globals, an emptied `INTERNAL` object, and a bundle without `import()`. The worker refuses to start when it does not run under the strict policy; where the browser reports no violation the proof is partial (design note).
