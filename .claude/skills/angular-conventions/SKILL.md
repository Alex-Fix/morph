---
name: angular-conventions
description: Conventions for the Morph Angular app in web/. Use when adding or changing a tool slice, component, worker runner, route or PWA/service-worker config.
---

# Angular conventions (web/)

- Layout: one flat folder per tool, `src/app/tools/<tool>/` (page, services, workers, pure logic and specs side by side; no domain/application/infrastructure/ui subfolders), plus `core/`. Keep the pure logic in separate files with no Angular or DOM, so it is trivially unit-testable.
- Each tool is a lazy-loaded route and is registered in `core/tools/tool-registry.ts`. Wasm or heavy libs load only when the tool opens.
- Work runs in a Web Worker behind a typed `ToolRunner<TIn, TOut>` (see existing `*-runner.ts`). Never block the UI thread; support cancel by terminating the worker.
- Components: standalone, `ChangeDetectionStrategy.OnPush`, signals and `computed` for state, `inject()` for DI, new control flow (`@if`, `@for` with `track`).
- Accessibility: real `<button>`/`<label>`, `aria-sort`/`aria-pressed`/`role="alert"` where relevant, visible focus, keyboard operable. Follow the Apple HIG look used by the existing pages (light theme first).
- A tool with an explicit main action shows its outcome with `shared/result-view.ts` (`appResultArea` and `aria-describedby` on the result, `view.start()` at the start, `view.show()` / `view.error()` when done); never for live results.
- A tool that starts from a file uses `<app-file-drop>` (`shared/file-drop.ts`), never its own drop handlers or file input. Check the new file as a candidate with `FileCheck` (`core/files/file-check.ts`; images: `core/files/image-check.ts`), replace the open one only when it passes, and pass the text of `rejectedFileText` / `rejectedFilesText` to `[error]`. Set `[disabled]` while the tool is busy. Where one file fits, take `firstFile(files, accepts)` (`core/files/first-file.ts`). A tool whose main input is a text box uses `<app-file-drop compact>` in the head of that box with a `FilePick` (`shared/file-pick.ts`), reads the file with `readTextFile` (`core/files/text-file.ts`; any kind of file: `checkReadable`) and marks the box with `[class.drop-over]="drop.dragging()"`. In specs use `shared/file-drop.testing.ts`. A job that stops a shared worker also stops a check that waits there, so do not abort one while a check runs.
- Stats: record only content-free events through `StatsService` (tool, converter, ext, size, status). Never file names, content or text.
- Tests: Vitest (`npx ng test --no-watch`). Unit-test domain logic. Cover, as relevant: valid, invalid and large inputs, also through the `ToolRunner` port; stats events queue in IndexedDB while offline and flush once, idempotently, when back online; a tool's code and wasm load only when its route opens. Build must pass: `npm run build` (ng build plus the SEO pages, see the seo-discoverability skill; plain `npx ng build` is fine for a quick check).
- Node is not on PATH here: `export PATH=$HOME/.local/node/bin:$PATH`. dotnet: `export DOTNET_ROOT=$HOME/.dotnet PATH=$HOME/.dotnet:$PATH`.
- Never run `npm ci` while `ng serve` is running (it deletes node_modules under the watcher).
- PWA: large lazily needed assets go in a lazy `assetGroups` entry in `ngsw-config.json`, not in the eager prefetch group.
