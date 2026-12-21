import { beforeAll, describe, expect, it } from 'vitest';
import { PYODIDE_BASE, PYODIDE_FILES, PYODIDE_TOTAL_BYTES, PYODIDE_VERSION } from './python-assets';

// Tests run from web/. node:fs is loaded dynamically so the browser tsconfig needs no node types.
type Fs = { readFileSync(p: string, enc?: string): any; statSync(p: string): { size: number }; existsSync(p: string): boolean };
let fs: Fs;
beforeAll(async () => {
  const name = 'node:fs';
  fs = (await import(/* @vite-ignore */ name)) as Fs;
});

describe('Pyodide assets', () => {
  it('uses the version of the pinned package, exactly', () => {
    const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')) as { dependencies: Record<string, string> };
    expect(pkg.dependencies['pyodide']).toBe(PYODIDE_VERSION);
    const installed = JSON.parse(fs.readFileSync('node_modules/pyodide/package.json', 'utf8')) as { version: string; license: string };
    expect(installed.version).toBe(PYODIDE_VERSION);
    expect(installed.license).toBe('MPL-2.0');
  });
  it('serves from a folder named after the version', () => {
    expect(PYODIDE_BASE).toBe(`/pyodide/${PYODIDE_VERSION}/`);
  });
  it('lists the files with their real sizes (they feed the progress bar and the offline note)', () => {
    for (const f of PYODIDE_FILES) expect(fs.statSync(`node_modules/pyodide/${f.name}`).size, f.name).toBe(f.size);
    expect(PYODIDE_TOTAL_BYTES).toBeGreaterThan(12_000_000);
    expect(PYODIDE_TOTAL_BYTES).toBeLessThan(15_000_000);
  });
  it('copies the files and the notice in angular.json (build and development)', () => {
    const angular = fs.readFileSync('angular.json', 'utf8') as string;
    const copies = angular.split(`"output": "pyodide/${PYODIDE_VERSION}"`).length - 1;
    expect(copies).toBe(4); // pyodide files and notice, in two configurations
    for (const f of PYODIDE_FILES) expect(angular, f.name).toContain(f.name);
    expect(fs.existsSync('src/pyodide/NOTICE.txt')).toBe(true);
  });
});
