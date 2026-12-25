import { expect, it } from 'vitest';

type Fs = { readFileSync(p: string, enc: string): string; readdirSync(p: string, o: { recursive: true }): string[] };
const node = 'node:fs';
const fs = (await import(/* @vite-ignore */ node)) as Fs;

it('is in every worker script, directly or through serveTool, so that all their names change together', () => {
  const workers = fs.readdirSync('src/app', { recursive: true }).filter((f) => f.endsWith('.worker.ts'));
  expect(workers.length).toBeGreaterThan(15);
  expect(fs.readFileSync('src/app/core/tool-runner/worker-host.ts', 'utf8')).toMatch(/^import '\.\/worker-revision';/m);
  const without = workers.filter((f) => !/^import (?:\{[^}]*\} from )?'[./]*core\/tool-runner\/worker-(?:host|revision)';/m.test(fs.readFileSync(`src/app/${f}`, 'utf8')));
  expect(without).toEqual([]);
});
