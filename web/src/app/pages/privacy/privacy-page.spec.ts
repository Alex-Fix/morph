import { describe, expect, it } from 'vitest';
import { STATS_FIELDS } from './privacy-page';

describe('privacy page', () => {
  it('lists the statistics fields and never promises file names or content', () => {
    expect(STATS_FIELDS.length).toBeGreaterThanOrEqual(6);
    for (const f of STATS_FIELDS) expect(f.what.length).toBeGreaterThan(10);
    expect(STATS_FIELDS.map((f) => f.name).join(' ')).not.toMatch(/file name|content|ip/i);
  });
});
