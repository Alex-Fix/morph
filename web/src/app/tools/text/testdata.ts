/** Realistic made-up test data. Seeded, so the same seed always gives the same rows. Pure functions. */

export type Field = 'name' | 'first' | 'last' | 'email' | 'phone' | 'address' | 'city' | 'company' | 'uuid' | 'date' | 'integer' | 'boolean' | 'username' | 'ipv4';
export const FIELDS: readonly { id: Field; label: string }[] = [
  { id: 'name', label: 'Full name' }, { id: 'first', label: 'First name' }, { id: 'last', label: 'Last name' }, { id: 'email', label: 'Email' },
  { id: 'phone', label: 'Phone' }, { id: 'address', label: 'Street address' }, { id: 'city', label: 'City' }, { id: 'company', label: 'Company' },
  { id: 'uuid', label: 'UUID' }, { id: 'date', label: 'Date' }, { id: 'integer', label: 'Number (1–1000)' }, { id: 'boolean', label: 'True / false' },
  { id: 'username', label: 'Username' }, { id: 'ipv4', label: 'IPv4 address' },
];

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = ['Ada', 'Lin', 'Omar', 'Sofia', 'Kenji', 'Amara', 'Mateo', 'Priya', 'Noah', 'Elena', 'Yusuf', 'Hana', 'Lucas', 'Zara', 'Ivan', 'Mei', 'Tomas', 'Nia', 'Felix', 'Rosa'];
const LAST = ['Lovelace', 'Chen', 'Haddad', 'Rossi', 'Tanaka', 'Okafor', 'Garcia', 'Sharma', 'Miller', 'Petrova', 'Demir', 'Sato', 'Silva', 'Khan', 'Novak', 'Wang', 'Berg', 'Mensah', 'Weber', 'Ortiz'];
const STREET = ['Maple', 'Oak', 'Cedar', 'Elm', 'Lake', 'Hill', 'River', 'Park', 'Station', 'Market', 'Church', 'Mill'];
const KIND = ['Street', 'Avenue', 'Road', 'Lane', 'Way', 'Court'];
const CITY = ['Springfield', 'Riverton', 'Lakeside', 'Fairview', 'Kingston', 'Ashford', 'Westbury', 'Northfield', 'Oakdale', 'Brookhaven'];
const COMPANY = ['Northwind', 'Acme', 'Globex', 'Initech', 'Umbrella', 'Hooli', 'Vandelay', 'Stark', 'Wayne', 'Soylent'];
const SUFFIX = ['Labs', 'Systems', 'Group', 'Works', 'Partners', 'Studio'];
const DOMAINS = ['example.com', 'example.org', 'example.net', 'test.example'];
const WORDS = ('lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum fugiat nulla pariatur').split(' ');

const pick = <T>(r: () => number, a: readonly T[]) => a[Math.floor(r() * a.length)];
const int = (r: () => number, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
const p2 = (n: number) => String(n).padStart(2, '0');
const slug = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');

export function value(f: Field, r: () => number): string {
  switch (f) {
    case 'first': return pick(r, FIRST);
    case 'last': return pick(r, LAST);
    case 'name': return `${pick(r, FIRST)} ${pick(r, LAST)}`;
    case 'email': return `${slug(pick(r, FIRST))}.${slug(pick(r, LAST))}${int(r, 1, 99)}@${pick(r, DOMAINS)}`;
    case 'username': return `${slug(pick(r, FIRST))}_${slug(pick(r, LAST))}${int(r, 1, 99)}`;
    case 'phone': return `+1 ${int(r, 201, 989)} 555 01${p2(int(r, 0, 99))}`;
    case 'address': return `${int(r, 1, 999)} ${pick(r, STREET)} ${pick(r, KIND)}`;
    case 'city': return pick(r, CITY);
    case 'company': return `${pick(r, COMPANY)} ${pick(r, SUFFIX)}`;
    case 'uuid': {
      const h = (n: number) => Array.from({ length: n }, () => int(r, 0, 15).toString(16)).join('');
      return `${h(8)}-${h(4)}-4${h(3)}-${'89ab'[int(r, 0, 3)]}${h(3)}-${h(12)}`;
    }
    case 'date': return `${int(r, 2015, 2026)}-${p2(int(r, 1, 12))}-${p2(int(r, 1, 28))}`;
    case 'integer': return String(int(r, 1, 1000));
    case 'boolean': return r() < 0.5 ? 'true' : 'false';
    case 'ipv4': return `${pick(r, ['192.0.2', '198.51.100', '203.0.113'])}.${int(r, 1, 254)}`;
  }
}

export type Format = 'json' | 'csv' | 'lines';
export const MAX_ROWS = 1000;

export function generate(fields: Field[], count: number, seed: number, format: Format): string {
  if (!fields.length) return '';
  const n = Math.min(MAX_ROWS, Math.max(1, Math.floor(count) || 1));
  const r = rng(seed);
  const rows = Array.from({ length: n }, () => fields.map((f) => value(f, r)));
  if (format === 'lines') return rows.map((x) => x.join(' | ')).join('\n');
  if (format === 'csv') {
    const q = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
    return [fields.join(','), ...rows.map((x) => x.map(q).join(','))].join('\n');
  }
  const num = (f: Field) => f === 'integer';
  return JSON.stringify(rows.map((x) => Object.fromEntries(fields.map((f, i) => [f, num(f) ? Number(x[i]) : f === 'boolean' ? x[i] === 'true' : x[i]]))), null, 2);
}

export type LoremUnit = 'paragraphs' | 'sentences' | 'words';

export function lorem(unit: LoremUnit, count: number, seed: number): string {
  const r = rng(seed);
  const n = Math.min(200, Math.max(1, Math.floor(count) || 1));
  const sentence = (first: boolean) => {
    const len = int(r, 6, 14);
    const w = Array.from({ length: len }, () => pick(r, WORDS));
    if (first) { w[0] = 'lorem'; w[1] = 'ipsum'; }
    const s = w.join(' ');
    return s[0].toUpperCase() + s.slice(1) + '.';
  };
  if (unit === 'words') return Array.from({ length: n }, (_, i) => (i < 2 ? ['lorem', 'ipsum'][i] : pick(r, WORDS))).join(' ');
  const para = (first: boolean) => Array.from({ length: int(r, 3, 6) }, (_, i) => sentence(first && i === 0)).join(' ');
  if (unit === 'sentences') return Array.from({ length: n }, (_, i) => sentence(i === 0)).join(' ');
  return Array.from({ length: n }, (_, i) => para(i === 0)).join('\n\n');
}
