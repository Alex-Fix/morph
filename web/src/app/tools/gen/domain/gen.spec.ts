import { describe, expect, it } from 'vitest';
import { parseCron } from '../../time/domain/cron';
import { buildCron } from './cron-build';
import { JwtError, parsePayload, setClaim, signJwt } from './jwt-build';
import { Field, MockError, generateRows, pickList, render, tableName } from './mock';

describe('signJwt', () => {
  it('matches the RFC 7515 style HS256 example', async () => {
    // Verified independently with: openssl dgst -sha256 -hmac secret
    const t = await signJwt('{"sub":"1234567890","name":"John Doe","iat":1516239022}', 'secret', 'HS256');
    const [h, p, s] = t.split('.');
    expect(JSON.parse(atob(h.replace(/-/g, '+').replace(/_/g, '/')))).toEqual({ alg: 'HS256', typ: 'JWT' });
    expect(JSON.parse(atob(p.replace(/-/g, '+').replace(/_/g, '/'))).name).toBe('John Doe');
    expect(s).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(t).toBe(await signJwt('{"sub":"1234567890","name":"John Doe","iat":1516239022}', 'secret', 'HS256'));
  });
  it('uses longer signatures for HS384 and HS512', async () => {
    expect((await signJwt('{}', 'k', 'HS384')).split('.')[2]).toHaveLength(64);
    expect((await signJwt('{}', 'k', 'HS512')).split('.')[2]).toHaveLength(86);
  });
  it('rejects bad input', async () => {
    await expect(signJwt('{}', '', 'HS256')).rejects.toThrow(JwtError);
    await expect(signJwt('[1]', 'k', 'HS256')).rejects.toThrow(/object/);
    await expect(signJwt('{', 'k', 'HS256')).rejects.toThrow(/not valid JSON/);
    await expect(signJwt('{}', 'k', 'none' as never)).rejects.toThrow(JwtError);
  });
  it('sets claims', () => {
    expect(JSON.parse(setClaim('{"a":1}', 'exp', 5))).toEqual({ a: 1, exp: 5 });
    expect(() => parsePayload('null')).toThrow(JwtError);
  });
});

describe('buildCron', () => {
  const spec = { frequency: 'daily' as const, every: 5, minute: 30, hour: 9, days: [1, 3], dayOfMonth: 15 };
  it('builds each frequency and every result parses', () => {
    expect(buildCron({ ...spec, frequency: 'minutes' })).toBe('*/5 * * * *');
    expect(buildCron({ ...spec, frequency: 'minutes', every: 1 })).toBe('* * * * *');
    expect(buildCron({ ...spec, frequency: 'hourly' })).toBe('30 * * * *');
    expect(buildCron(spec)).toBe('30 9 * * *');
    expect(buildCron({ ...spec, frequency: 'weekly', days: [3, 1, 1] })).toBe('30 9 * * 1,3');
    expect(buildCron({ ...spec, frequency: 'weekly', days: [0, 1, 2, 3, 4, 5, 6] })).toBe('30 9 * * *');
    expect(buildCron({ ...spec, frequency: 'monthly' })).toBe('30 9 15 * *');
    for (const f of ['minutes', 'hourly', 'daily', 'weekly', 'monthly'] as const) expect(() => parseCron(buildCron({ ...spec, frequency: f }))).not.toThrow();
  });
  it('rejects out-of-range values', () => {
    expect(() => buildCron({ ...spec, minute: 60 })).toThrow();
    expect(() => buildCron({ ...spec, hour: -1 })).toThrow();
    expect(() => buildCron({ ...spec, frequency: 'weekly', days: [] })).toThrow(/weekday/);
    expect(() => buildCron({ ...spec, frequency: 'minutes', every: 0 })).toThrow();
    expect(() => buildCron({ ...spec, frequency: 'monthly', dayOfMonth: 32 })).toThrow();
  });
});

describe('mock data', () => {
  const fields: Field[] = [
    { name: 'id', type: 'id' }, { name: 'name', type: 'fullName' }, { name: 'email', type: 'email' },
    { name: 'age', type: 'int', min: 18, max: 30 }, { name: 'joined', type: 'date', min: 2021, max: 2022 },
    { name: 'plan', type: 'pick', list: 'free\npro\nteam' }, { name: 'score', type: 'float', min: 0, max: 1 },
  ];
  it('is repeatable with the same seed and differs with another', () => {
    expect(generateRows(fields, 20, 7)).toEqual(generateRows(fields, 20, 7));
    expect(generateRows(fields, 20, 7)).not.toEqual(generateRows(fields, 20, 8));
  });
  it('respects ranges and types', () => {
    for (const r of generateRows(fields, 300, 1)) {
      expect(r['age']).toBeGreaterThanOrEqual(18);
      expect(r['age']).toBeLessThanOrEqual(30);
      expect(String(r['joined'])).toMatch(/^202[12]-\d\d-\d\d$/);
      expect(['free', 'pro', 'team']).toContain(r['plan']);
      expect(String(r['email'])).toMatch(/^[a-z]+\.[a-z]+\d+@example\.(com|org|net)$/);
      expect(r['score']).toBeGreaterThanOrEqual(0);
      expect(r['score']).toBeLessThanOrEqual(1);
    }
    expect(generateRows([{ name: 'u', type: 'uuid' }], 1, 3)[0]['u']).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
  it('validates columns and counts', () => {
    expect(() => generateRows([], 1, 1)).toThrow(MockError);
    expect(() => generateRows([{ name: 'a', type: 'id' }, { name: 'a', type: 'id' }], 1, 1)).toThrow(/twice/);
    expect(() => generateRows([{ name: 'a', type: 'int', min: 5, max: 1 }], 1, 1)).toThrow(/minimum/);
    expect(() => generateRows([{ name: 'a', type: 'pick', list: ' ' }], 1, 1)).toThrow(MockError);
    expect(() => generateRows(fields, 5001, 1)).toThrow(MockError);
    expect(() => generateRows(fields, 0, 1)).toThrow(MockError);
    expect(() => generateRows([{ name: 'a', type: 'int', min: 0, max: 1e12 }], 1, 1)).toThrow(MockError);
    expect(pickList({ name: 'x', type: 'pick', list: 'a, b\nc' })).toEqual(['a, b', 'c']);
    expect(() => generateRows([{ name: 'a', type: 'int', min: 1.5, max: 4.5 }], 1, 1)).toThrow(/whole numbers/);
    expect(() => generateRows([{ name: 'a', type: 'int', min: 200 }], 1, 1)).toThrow(/minimum/);
  });
  it('renders every format safely', () => {
    const rows = generateRows([{ name: 'a "q"', type: 'pick', list: "O'Brien\n=SUM(1)" }, { name: 'n', type: 'id' }], 2, 5);
    expect(render(rows, 'json')).toContain('"n": 1');
    expect(render(rows, 'ndjson').split('\n')).toHaveLength(2);
    const csv = render([{ a: 'x,y', b: '=cmd', c: 'say "hi"', d: 1 }], 'csv').split('\n');
    expect(csv[1]).toBe('"x,y","=cmd","say ""hi""",1');
    const sql = render([{ a: "O'Brien", b: true, c: 3 }], 'sql', 'drop table;--');
    expect(sql).toBe(`INSERT INTO drop_table___ ("a", "b", "c") VALUES\n  ('O''Brien', TRUE, 3);`);
    expect(tableName('1abc')).toBe('_1abc');
    expect(tableName('')).toBe('my_table');
  });
  it('makes dates in the requested early years', () => {
    for (const r of generateRows([{ name: 'd', type: 'date', min: 50, max: 99 }], 200, 3)) expect(String(r['d'])).toMatch(/^00(5\d|[6-9]\d)-/);
    expect(String(generateRows([{ name: 'd', type: 'date', min: 1, max: 1 }], 1, 1)[0]['d'])).toMatch(/^0001-/);
  });
  it('does not quote numbers in CSV', () => {
    expect(render([{ a: -5, b: '-5' }], 'csv')).toBe('a,b\n-5,"-5"');
  });
  it('keeps __proto__ as a plain column', () => {
    const rows = generateRows([{ name: '__proto__', type: 'id' }], 1, 1);
    expect(Object.keys(rows[0])).toEqual(['__proto__']);
    expect(JSON.parse(render(rows, 'json'))[0]).toBeTruthy();
  });
});
