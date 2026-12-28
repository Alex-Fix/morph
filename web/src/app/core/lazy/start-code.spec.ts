import { describe, expect, it } from 'vitest';

type Fs = { readFileSync(p: string, enc: string): string; existsSync(p: string): boolean };

/** Files that are only for later. A plain import of one of them anywhere in the start code would put it back into the first download. */
const LATER = [
  'core/palette/palette.ts', 'core/palette/palette-held.ts', 'core/palette/pasted-text.ts', 'core/files/file-actions.ts', 'core/search/highlight.ts',
  'core/help/help-panel.ts', 'core/help/help-data.ts', 'core/units/conversion.ts', 'core/units/units.ts', 'core/tour/tour.ts', 'core/tour/welcome.ts',
  'core/i18n/language-offer.ts',
];

describe('start code', () => {
  it('has no plain import of what is loaded later', async () => {
    const name = 'node:fs'; // dynamic so the browser tsconfig needs no node types
    const fs = (await import(/* @vite-ignore */ name)) as Fs;
    const from = new Map<string, string>([['src/main.ts', '']]);
    for (const file of from.keys()) {
      for (const m of fs.readFileSync(file, 'utf8').matchAll(/^(?:import|export) (?!type\b)(?:[^;]*?from )?'(\.[^']+)'/gm)) {
        const path = new URL(`${m[1]}.ts`, `file:///${file}`).pathname.slice(1);
        if (fs.existsSync(path) && !from.has(path)) from.set(path, file);
      }
    }
    expect(from.size).toBeGreaterThan(50);
    for (const f of LATER) {
      expect(fs.existsSync(`src/app/${f}`), f).toBe(true);
      expect(from.get(`src/app/${f}`), `${f} is imported by`).toBeUndefined();
    }
  });
});
