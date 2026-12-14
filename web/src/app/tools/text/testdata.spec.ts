import { describe, expect, it } from 'vitest';
import { generate, lorem, rng } from './testdata';

describe('test data', () => {
  it('is repeatable for a seed and differs between seeds', () => {
    const f = ['name', 'email'] as const;
    expect(generate([...f], 5, 7, 'json')).toBe(generate([...f], 5, 7, 'json'));
    expect(generate([...f], 5, 7, 'json')).not.toBe(generate([...f], 5, 8, 'json'));
    const a = rng(1), b = rng(1);
    expect([a(), a()]).toEqual([b(), b()]);
  });
  it('gives well-formed values', () => {
    const rows = JSON.parse(generate(['email', 'uuid', 'date', 'integer', 'boolean', 'ipv4', 'phone'], 50, 3, 'json'));
    expect(rows).toHaveLength(50);
    for (const r of rows) {
      expect(r.email).toMatch(/^[a-z]+\.[a-z]+\d+@(example\.(com|org|net)|test\.example)$/);
      expect(r.uuid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      expect(r.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(typeof r.integer).toBe('number');
      expect(typeof r.boolean).toBe('boolean');
      expect(r.phone).toMatch(/^\+1 [2-9]\d\d 555 01\d\d$/);
      expect(r.ipv4).toMatch(/^(192\.0\.2|198\.51\.100|203\.0\.113)\.\d+$/);
    }
  });
  it('writes CSV with a header, and limits rows', () => {
    const csv = generate(['name', 'city'], 3, 1, 'csv').split('\n');
    expect(csv[0]).toBe('name,city');
    expect(csv).toHaveLength(4);
    expect(generate(['name'], 99999, 1, 'lines').split('\n')).toHaveLength(1000);
    expect(generate([], 5, 1, 'json')).toBe('');
  });
  it('makes placeholder text', () => {
    expect(lorem('words', 5, 1).split(' ')).toHaveLength(5);
    expect(lorem('words', 5, 1).startsWith('lorem ipsum')).toBe(true);
    expect(lorem('paragraphs', 3, 1).split('\n\n')).toHaveLength(3);
    expect(lorem('sentences', 4, 2)).toMatch(/^Lorem ipsum/);
    expect(lorem('sentences', 4, 2)).toBe(lorem('sentences', 4, 2));
  });
});
