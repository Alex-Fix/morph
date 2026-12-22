import { describe, expect, it } from 'vitest';
import { STATS_FIELDS } from './privacy-page';

describe('privacy page', () => {
  it('lists the statistics fields and never promises file names or content', () => {
    expect(STATS_FIELDS.length).toBeGreaterThanOrEqual(6);
    for (const f of STATS_FIELDS) expect(f.what.length).toBeGreaterThan(10);
    expect(STATS_FIELDS.map((f) => f.name).join(' ')).not.toMatch(/file name|content|ip/i);
  });
  it('names the hidden extension tip and its key', () => {
    const f = STATS_FIELDS.find((x) => x.name === 'Extension offer');
    expect(f?.what).toContain('morph.extension-tip');
    expect(f?.what).toMatch(/never sent/);
  });
  it('names the code editor choice and its key, and says code is never saved', () => {
    const f = STATS_FIELDS.find((x) => x.name === 'Code editor choice');
    expect(f?.what).toContain('morph.editor');
    expect(f?.what).toMatch(/code is never saved/);
  });
});
