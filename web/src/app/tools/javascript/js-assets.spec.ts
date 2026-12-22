import { beforeAll, describe, expect, it } from 'vitest';
import { HELP } from '../../core/help/help-data';
import { formatBytes } from '../../core/sandbox/sandbox-format';
import { QUICKJS_BASE, QUICKJS_BYTES, QUICKJS_FILES, QUICKJS_NG_VERSION, QUICKJS_VERSION } from './js-assets';

// Tests run from web/. node:fs is loaded dynamically so the browser tsconfig needs no node types.
type Fs = { readFileSync(p: string, enc?: string): any; statSync(p: string): { size: number }; existsSync(p: string): boolean };
let fs: Fs;
beforeAll(async () => {
  const name = 'node:fs';
  fs = (await import(/* @vite-ignore */ name)) as Fs;
});

const DIR = 'node_modules/quickjs-wasi';
const SOURCES = { engine: `${DIR}/quickjs.wasm`, encoding: `${DIR}/extensions/encoding/encoding.so`, structuredClone: `${DIR}/extensions/structured-clone/structured-clone.so` } as const;

describe('QuickJS assets', () => {
  it('pins the package exactly, under the MIT licence', () => {
    const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')) as { dependencies: Record<string, string> };
    expect(pkg.dependencies['quickjs-wasi']).toBe(QUICKJS_VERSION);
    const installed = JSON.parse(fs.readFileSync(`${DIR}/package.json`, 'utf8')) as { version: string; license: string };
    expect(installed.version).toBe(QUICKJS_VERSION);
    expect(installed.license).toBe('MIT');
    expect(Object.keys(pkg.dependencies).filter((n) => /quickjs/.test(n))).toEqual(['quickjs-wasi']);
  });
  it('serves the files from a folder named after the version, with their real size', () => {
    expect(QUICKJS_BASE).toBe(`/quickjs/quickjs-wasi-${QUICKJS_VERSION}/`);
    let size = 0;
    for (const [key, src] of Object.entries(SOURCES)) {
      expect(QUICKJS_FILES[key as keyof typeof SOURCES]).toBe(`${QUICKJS_BASE}${src.split('/').pop()}`);
      size += fs.statSync(src).size;
    }
    expect(size).toBe(QUICKJS_BYTES);
  });
  it('names the size in the help text', () => {
    expect(HELP['javascript']?.steps[0]).toContain(`about ${formatBytes(QUICKJS_BYTES)}`);
  });
  it('copies the files and the notice in angular.json (build and development)', () => {
    const angular = fs.readFileSync('angular.json', 'utf8') as string;
    expect(angular.split(`"output": "quickjs/quickjs-wasi-${QUICKJS_VERSION}"`).length - 1).toBe(8);
    const notice = fs.readFileSync('src/quickjs/NOTICE.txt', 'utf8') as string;
    expect(notice).toContain(`quickjs-wasi ${QUICKJS_VERSION}`);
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
    for (const f of ['index.js', 'extensions.js', 'wasi-shim.js'].map((n) => `${DIR}/dist/${n}`)) {
      const src = (fs.readFileSync(f, 'utf8') as string).replace(/\/\*[\s\S]*?\*\//g, '');
      expect(src, f).not.toMatch(/\beval\s*\(|new Function\s*\(/);
    }
  });
});
