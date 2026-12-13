# Morph web app

Angular app for Morph (see the [root README](../README.md) for the overview, tools and setup).

## Commands

```bash
npm ci                    # install (do not run while ng serve is running)
npx ng serve              # http://localhost:4200, proxies /api to http://localhost:5216
npx ng build              # production build in dist/web
npx ng test --no-watch    # Vitest unit tests
npm run check:assets      # verifies the versioned ffmpeg folder matches the installed packages
```

## Structure

```
src/app/core/         shell helpers: tool registry, ToolRunner/worker host, stats outbox and service, app version
src/app/pages/        home and privacy pages
src/app/tools/<tool>/ domain (pure TS) · application (services, stats) · infrastructure (workers, runners) · ui
public/               icons and manifest
ngsw-config.json      service worker: app shell prefetched, ffmpeg core cached lazily
```

Each tool is a lazy route. Heavy libraries (pdf-lib, ffmpeg.wasm, qrcode-generator) load only when their tool opens.
