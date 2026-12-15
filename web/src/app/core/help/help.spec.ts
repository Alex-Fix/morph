import { describe, expect, it } from 'vitest';
import { HELP } from './help-data';
import { TOOLS } from '../tools/tool-registry';
import { dict as pl } from '../i18n/lang/pl/tools/help';

describe('tool help', () => {
  it('covers every ready tool with three steps', () => {
    for (const t of TOOLS.filter((x) => x.ready)) {
      expect(HELP[t.id], t.id).toBeDefined();
      expect(HELP[t.id].steps).toHaveLength(3);
    }
    for (const id of Object.keys(HELP)) expect(TOOLS.some((t) => t.id === id), id).toBe(true);
  });

  it('has a translation for every step', () => {
    for (const [id, h] of Object.entries(HELP)) for (const s of h.steps) expect(pl[s], `${id}: ${s}`).toBeTruthy();
  });

  it('keeps examples small enough to hand over', () => {
    for (const h of Object.values(HELP)) if (h.sample) expect(h.sample.text.length).toBeLessThan(1000);
  });
});
