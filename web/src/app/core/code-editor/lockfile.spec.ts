import { beforeAll, describe, expect, it } from 'vitest';

// Two copies of @codemirror/state (or view) break CodeMirror at run time ("Unrecognized extension value"). Upgrade the
// CodeMirror packages together, pinned exactly.
type Fs = { readFileSync(p: string, enc?: string): any };
let fs: Fs;
beforeAll(async () => {
  const name = 'node:fs';
  fs = (await import(/* @vite-ignore */ name)) as Fs;
});

const PINNED = ['@codemirror/state', '@codemirror/view', '@codemirror/language', '@codemirror/commands', '@codemirror/search', '@codemirror/lang-python', '@codemirror/lang-sql', '@codemirror/lang-javascript', '@codemirror/legacy-modes', '@lezer/highlight'];

describe('CodeMirror in the lockfile', () => {
  it('has exactly one @codemirror/state and one @codemirror/view', () => {
    const lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8')) as { packages: Record<string, unknown> };
    for (const name of ['@codemirror/state', '@codemirror/view']) {
      const copies = Object.keys(lock.packages).filter((p) => p === `node_modules/${name}` || p.endsWith(`/node_modules/${name}`));
      expect(copies, name).toEqual([`node_modules/${name}`]);
    }
  });
  it('pins every direct CodeMirror dependency to an exact version', () => {
    const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')) as { dependencies: Record<string, string> };
    for (const name of PINNED) expect(pkg.dependencies[name], name).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
