export class MockError extends Error {}

export type FieldType =
  | 'id' | 'uuid' | 'firstName' | 'lastName' | 'fullName' | 'email' | 'phone' | 'city' | 'country' | 'company'
  | 'int' | 'float' | 'bool' | 'date' | 'word' | 'sentence' | 'pick';

export interface Field { name: string; type: FieldType; min?: number; max?: number; list?: string }
export type MockFormat = 'json' | 'ndjson' | 'csv' | 'sql';

export const MAX_ROWS = 5000;
export const MAX_FIELDS = 30;

export const FIELD_TYPES: readonly { id: FieldType; label: string }[] = [
  { id: 'id', label: 'Row number' }, { id: 'uuid', label: 'UUID' }, { id: 'firstName', label: 'First name' }, { id: 'lastName', label: 'Last name' },
  { id: 'fullName', label: 'Full name' }, { id: 'email', label: 'Email' }, { id: 'phone', label: 'Phone' }, { id: 'city', label: 'City' },
  { id: 'country', label: 'Country' }, { id: 'company', label: 'Company' }, { id: 'int', label: 'Integer' }, { id: 'float', label: 'Decimal' },
  { id: 'bool', label: 'Yes / no' }, { id: 'date', label: 'Date' }, { id: 'word', label: 'Word' }, { id: 'sentence', label: 'Sentence' },
  { id: 'pick', label: 'One of my values' },
];

const FIRST = ['Ava', 'Liam', 'Noah', 'Emma', 'Olivia', 'Mia', 'Lucas', 'Sofia', 'Ethan', 'Isla', 'Mateo', 'Zoe', 'Aria', 'Leo', 'Nora', 'Kai', 'Maya', 'Omar', 'Yuki', 'Ivan', 'Amara', 'Diego', 'Priya', 'Hugo'];
const LAST = ['Smith', 'Garcia', 'Kim', 'Nguyen', 'Muller', 'Rossi', 'Silva', 'Ivanov', 'Khan', 'Tanaka', 'Novak', 'Dubois', 'Okafor', 'Haddad', 'Larsen', 'Costa', 'Singh', 'Park', 'Walker', 'Reyes'];
const CITIES = ['Berlin', 'Lisbon', 'Austin', 'Osaka', 'Nairobi', 'Toronto', 'Prague', 'Lima', 'Oslo', 'Seoul', 'Cairo', 'Dublin', 'Mumbai', 'Sydney', 'Warsaw', 'Denver'];
const COUNTRIES = ['Germany', 'Portugal', 'United States', 'Japan', 'Kenya', 'Canada', 'Czechia', 'Peru', 'Norway', 'South Korea', 'Egypt', 'Ireland', 'India', 'Australia', 'Poland', 'Brazil'];
const COMPANY_A = ['Blue', 'Nova', 'Atlas', 'Pixel', 'Summit', 'Orbit', 'Harbor', 'Quartz', 'Ember', 'Cedar'];
const COMPANY_B = ['Labs', 'Works', 'Systems', 'Partners', 'Group', 'Studio', 'Dynamics', 'Logistics'];
const WORDS = ['amber', 'river', 'signal', 'paper', 'orbit', 'maple', 'quiet', 'copper', 'lantern', 'meadow', 'falcon', 'harbor', 'window', 'pixel', 'velvet', 'thunder', 'garden', 'puzzle', 'winter', 'anchor'];
const DOMAINS = ['example.com', 'example.org', 'example.net'];

export type Rng = () => number;

/** Small seeded generator, so the same seed gives the same data. */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T>(r: Rng, a: readonly T[]): T => a[Math.floor(r() * a.length)];
const between = (r: Rng, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));

function uuid(r: Rng): string {
  const b = Array.from({ length: 16 }, () => Math.floor(r() * 256));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function pickList(f: Field): string[] {
  return (f.list ?? '').split(/\r?\n/).map((x) => x.trim()).filter((x) => x !== '');
}

function value(f: Field, r: Rng, row: number): string | number | boolean {
  switch (f.type) {
    case 'id': return row + 1;
    case 'uuid': return uuid(r);
    case 'firstName': return pick(r, FIRST);
    case 'lastName': return pick(r, LAST);
    case 'fullName': return `${pick(r, FIRST)} ${pick(r, LAST)}`;
    case 'email': return `${pick(r, FIRST)}.${pick(r, LAST)}${between(r, 1, 99)}@${pick(r, DOMAINS)}`.toLowerCase();
    case 'phone': return `+1-555-${String(between(r, 0, 9999)).padStart(4, '0')}`;
    case 'city': return pick(r, CITIES);
    case 'country': return pick(r, COUNTRIES);
    case 'company': return `${pick(r, COMPANY_A)} ${pick(r, COMPANY_B)}`;
    case 'int': return between(r, f.min ?? 0, f.max ?? 100);
    case 'float': {
      const lo = f.min ?? 0, hi = f.max ?? 100;
      return Math.round((lo + r() * (hi - lo)) * 100) / 100;
    }
    case 'bool': return r() < 0.5;
    case 'date': {
      const year = (y: number) => { const d = new Date(0); d.setUTCFullYear(y, 0, 1); return d.getTime(); }; // Date.UTC maps 0-99 to 1900-1999
      const from = year(f.min ?? 2020), to = year((f.max ?? 2025) + 1) - 1;
      return new Date(from + Math.floor(r() * (to - from))).toISOString().slice(0, 10);
    }
    case 'word': return pick(r, WORDS);
    case 'sentence': {
      const s = Array.from({ length: between(r, 4, 9) }, () => pick(r, WORDS)).join(' ');
      return s[0].toUpperCase() + s.slice(1) + '.';
    }
    case 'pick': return pick(r, pickList(f));
  }
}

export function validateFields(fields: readonly Field[]): void {
  if (fields.length === 0) throw new MockError('Add at least one column.');
  if (fields.length > MAX_FIELDS) throw new MockError(`Too many columns (limit ${MAX_FIELDS}).`);
  const seen = new Set<string>();
  for (const f of fields) {
    const n = f.name.trim();
    if (n === '') throw new MockError('Every column needs a name.');
    if (/[\u0000-\u001f]/.test(n)) throw new MockError('Column names cannot contain control characters.');
    if (seen.has(n)) throw new MockError(`The column name "${n}" is used twice.`);
    seen.add(n);
    if (f.type === 'int' || f.type === 'float' || f.type === 'date') {
      const lo = f.min ?? (f.type === 'date' ? 2020 : 0), hi = f.max ?? (f.type === 'date' ? 2025 : 100);
      if (lo > hi) throw new MockError(`In "${n}", the minimum is larger than the maximum.`);
    }
    if (f.type === 'int') {
      for (const v of [f.min, f.max]) if (v !== undefined && !Number.isInteger(v)) throw new MockError(`In "${n}", an integer column needs whole numbers. Use Decimal for fractions.`);
    }
    if (f.type === 'int' || f.type === 'float') {
      for (const v of [f.min, f.max]) if (v !== undefined && !(Math.abs(v) <= 1e9)) throw new MockError(`In "${n}", numbers must be between -1,000,000,000 and 1,000,000,000.`);
    }
    if (f.type === 'date') {
      for (const v of [f.min, f.max]) if (v !== undefined && !(Number.isInteger(v) && v >= 1 && v <= 9999)) throw new MockError(`In "${n}", years must be whole numbers from 1 to 9999.`);
    }
    if (f.type === 'pick' && pickList(f).length === 0) throw new MockError(`In "${n}", enter some values, one per line.`);
  }
}

export type Row = Record<string, string | number | boolean>;

export function generateRows(fields: readonly Field[], count: number, seed: number): Row[] {
  validateFields(fields);
  if (!Number.isInteger(count) || count < 1 || count > MAX_ROWS) throw new MockError(`Rows must be a whole number from 1 to ${MAX_ROWS}.`);
  const r = mulberry32(Math.floor(seed));
  const rows: Row[] = [];
  for (let i = 0; i < count; i++) {
    const row = Object.create(null) as Row; // names such as "__proto__" stay ordinary keys
    for (const f of fields) row[f.name.trim()] = value(f, r, i);
    rows.push(row);
  }
  return rows;
}

function csvCell(v: string | number | boolean): string {
  const s = String(v);
  if (typeof v !== 'string') return s;
  return /[",\r\n]/.test(s) || /^[=+\-@\t]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function sqlLiteral(v: string | number | boolean): string {
  if (typeof v === 'number') return String(v);
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  return `'${v.replace(/'/g, "''")}'`;
}

export function tableName(raw: string): string {
  const t = raw.trim().replace(/[^A-Za-z0-9_]/g, '_');
  return t === '' ? 'my_table' : (/^\d/.test(t) ? `_${t}` : t).slice(0, 63);
}

export function render(rows: readonly Row[], format: MockFormat, table = 'my_table'): string {
  const cols = rows.length ? Object.keys(rows[0]) : [];
  switch (format) {
    case 'json': return JSON.stringify(rows, null, 2);
    case 'ndjson': return rows.map((r) => JSON.stringify(r)).join('\n');
    case 'csv': return [cols.map(csvCell).join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\n');
    case 'sql': {
      const q = (c: string) => `"${c.replace(/"/g, '""')}"`;
      const head = `INSERT INTO ${tableName(table)} (${cols.map(q).join(', ')}) VALUES\n`;
      return head + rows.map((r) => `  (${cols.map((c) => sqlLiteral(r[c])).join(', ')})`).join(',\n') + ';';
    }
  }
}
