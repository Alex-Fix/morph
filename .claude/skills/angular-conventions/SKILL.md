---
name: angular-conventions
description: Conventions for the Morph Angular app in web/. Use when adding or changing a tool slice, component, worker runner, route or PWA/service-worker config.
---

# Angular conventions (web/)

- Layout: `src/app/tools/<tool>/{domain,application,infrastructure,ui}` plus `core/`. Domain is pure TypeScript (no Angular, no DOM), so it is trivially unit-testable.
- Each tool is a lazy-loaded route and is registered in `core/tools/tool-registry.ts`. Wasm or heavy libs load only when the tool opens.
- Work runs in a Web Worker behind a typed `ToolRunner<TIn, TOut>` (see existing `*-runner.ts`). Never block the UI thread; support cancel by terminating the worker.
- Components: standalone, `ChangeDetectionStrategy.OnPush`, signals and `computed` for state, `inject()` for DI, new control flow (`@if`, `@for` with `track`).
- Accessibility: real `<button>`/`<label>`, `aria-sort`/`aria-pressed`/`role="alert"` where relevant, visible focus, keyboard operable. Follow the Apple HIG look used by the existing pages (light theme first).
- Stats: record only content-free events through `StatsService` (tool, converter, ext, size, status). Never file names, content or text.
- Tests: Vitest (`npx ng test --no-watch`). Unit-test domain logic. Build must pass: `npm run build` (ng build plus the SEO pages, see the seo-discoverability skill; plain `npx ng build` is fine for a quick check).
- Node is not on PATH here: `export PATH=$HOME/.local/node/bin:$PATH`. dotnet: `export DOTNET_ROOT=$HOME/.dotnet PATH=$HOME/.dotnet:$PATH`.
- Never run `npm ci` while `ng serve` is running (it deletes node_modules under the watcher).
- PWA: large lazily needed assets go in a lazy `assetGroups` entry in `ngsw-config.json`, not in the eager prefetch group.
