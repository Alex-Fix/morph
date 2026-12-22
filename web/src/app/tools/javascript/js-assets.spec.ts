import { beforeAll, describe, expect, it } from 'vitest';
import { QUICKJS_BASE, QUICKJS_NG_VERSION, QUICKJS_VERSION, QUICKJS_WASM, QUICKJS_WASM_BYTES } from './js-assets';

// Tests run from web/. node:fs is loaded dynamically so the browser tsconfig needs no node types.
type Fs = { readFileSync(p: string, enc?: string): any; statSync(p: string): { size: number }; existsSync(p: string): boolean };
let fs: Fs;
beforeAll(async () => {
  const name = 'node:fs';
  fs = (await import(/* @vite-ignore */ name)) as Fs;
});

const PACKAGES = ['quickjs-emscripten-core', '@jitl/quickjs-ffi-types', '@jitl/quickjs-ng-wasmfile-release-sync'];

describe('QuickJS assets', () => {
  it('pins the three packages exactly to one version, all MIT', () => {
    const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')) as { dependencies: Record<string, string> };
    for (const name of PACKAGES) {
      expect(pkg.dependencies[name], name).toBe(QUICKJS_VERSION);
      const installed = JSON.parse(fs.readFileSync(`node_modules/${name}/package.json`, 'utf8')) as { version: string; license: string };
      expect(installed.version, name).toBe(QUICKJS_VERSION);
      expect(installed.license, name).toBe('MIT');
    }
    // The umbrella package pulls four builds (two of them debug builds); only the one release build is used.
    expect(pkg.dependencies['quickjs-emscripten']).toBeUndefined();
  });
  it('is the QuickJS-ng release the note names', () => {
    expect(fs.readFileSync('node_modules/@jitl/quickjs-ng-wasmfile-release-sync/README.md', 'utf8')).toContain(`releases/tag/v${QUICKJS_NG_VERSION}`);
  });
  it('serves the wasm from a folder named after the version, with its real size', () => {
    expect(QUICKJS_BASE).toBe(`/quickjs/ng-${QUICKJS_VERSION}/`);
    expect(QUICKJS_WASM).toBe(`${QUICKJS_BASE}emscripten-module.wasm`);
    expect(fs.statSync('node_modules/@jitl/quickjs-ng-wasmfile-release-sync/dist/emscripten-module.wasm').size).toBe(QUICKJS_WASM_BYTES);
  });
  it('copies the wasm and the notice in angular.json (build and development)', () => {
    const angular = fs.readFileSync('angular.json', 'utf8') as string;
    expect(angular.split(`"output": "quickjs/ng-${QUICKJS_VERSION}"`).length - 1).toBe(4);
    const notice = fs.readFileSync('src/quickjs/NOTICE.txt', 'utf8') as string;
    expect(notice).toContain(`quickjs-emscripten ${QUICKJS_VERSION}`);
    expect(notice).toContain(`QuickJS-ng v${QUICKJS_NG_VERSION}`);
    expect(notice).toContain('Permission is hereby granted');
  });
  it('caches the folder lazily in the service worker', () => {
    const ngsw = JSON.parse(fs.readFileSync('ngsw-config.json', 'utf8')) as { assetGroups: { name: string; installMode: string; updateMode: string; resources: { files: string[] } }[] };
    const g = ngsw.assetGroups.find((x) => x.name === 'quickjs');
    expect(g?.installMode).toBe('lazy');
    expect(g?.updateMode).toBe('lazy');
    expect(g?.resources.files).toEqual(['/quickjs/**']);
  });
  it('has a loader without eval or new Function (the CSP has no unsafe-eval)', () => {
    for (const f of ['node_modules/@jitl/quickjs-ng-wasmfile-release-sync/dist/emscripten-module.browser.mjs', 'node_modules/@jitl/quickjs-ng-wasmfile-release-sync/dist/ffi.mjs', 'node_modules/quickjs-emscripten-core/dist/index.mjs']) {
      const src = fs.readFileSync(f, 'utf8') as string;
      expect(src, f).not.toMatch(/\beval\s*\(|new Function\s*\(/);
    }
  });
});
