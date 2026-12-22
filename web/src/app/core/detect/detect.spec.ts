import { describe, expect, it } from 'vitest';
import { DetectKind, SCAN_LIMIT, detect, splitRegex } from './detect';

const yes = (kind: DetectKind, ...samples: string[]) => { for (const s of samples) expect(detect(s), s).toBe(kind); };
const no = (...samples: string[]) => { for (const s of samples) expect(detect(s), s).toBeNull(); };

describe('detect', () => {
  it('JSON', () => {
    yes('json', '{"a":1}', '[1,2]', '  {\n "a": [true, null]\n}  ', '[]');
    no('{nope', '[1,2', '{a:1}', 'hello world', '[x]', '"just a string"');
  });

  it('JWT', () => {
    yes('jwt', 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2ln', 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.');
    no('www.example.com', 'one.two.three', 'a.b.c', '1.2.3.4', 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0');
  });

  it('Base64', () => {
    yes('base64', 'SGVsbG8sIHdvcmxkISBIZWxsbywgd29ybGQh', 'SGVsbG8gV29ybGQ=', 'eyJhIjoxLCJiIjoyfQ==', 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ');
    // A wrapped block with line breaks.
    yes('base64', 'SGVsbG8sIHdvcmxkISBIZWxsbywg\nd29ybGQhIEhlbGxvLCB3b3JsZCE=');
    no('internationalization', 'HelloWorldThisIsAWord1', 'Content-Type-Header-Name-2024', 'abcd', 'deadbeefdeadbeefdeadbeefdeadbeef', 'hello world, this is plain text', 'Hello==', 'src/app/core/detect/detect');
  });

  it('URL-encoded text', () => {
    yes('urlencoded', 'Hello%20World%21', 'https://example.com/a%20b?q=caf%C3%A9', 'a%2Fb');
    no('100%', 'plain text', '50% off', '%zz', 'a b%20c', '%d items', 'https://example.com/path');
  });

  it('Unix timestamp', () => {
    yes('timestamp', '1700000000', '1700000000000', ' 1000000000 ');
    no('12345', '5551234567', '20240115', '99999999999', '1700000000.5', '17000000000000', '900000000');
  });

  it('colour code', () => {
    yes('color', '#0066cc', '#FFF', 'rgb(0, 102, 204)', 'rgba(0,102,204,0.5)', 'rgb(0 102 204 / 50%)', 'hsl(210, 100%, 40%)');
    no('#12', '#1234', '#ggg', 'rgb(300, 0, 0)', 'rgb(1,2)', 'red', '0066cc', 'hsl(210, 100, 40)', '#0066ccdd');
  });

  it('UUID', () => {
    yes('uuid', '123e4567-e89b-12d3-a456-426614174000', '123E4567-E89B-12D3-A456-426614174000');
    no('123e4567-e89b-12d3-a456-42661417400', '123e4567e89b12d3a456426614174000', '123e4567-e89b-12d3-a456-42661417400g', 'not-a-uuid');
  });

  it('cron expression', () => {
    yes('cron', '*/5 * * * *', '0 9 * * 1-5', '30 2 1 jan *', '0 0 12 * * ?', '@daily', '15 10 * * mon-fri');
    no('1 2 3 4 5', 'the quick brown fox jumps', '60 * * * *', '* * * *', '99 99 * * *', '0 25 * * *', 'a b c d e');
  });

  it('regex', () => {
    yes('regex', '/^\\d{3}-\\d{4}$/', '/[a-z]+/gi', '^[a-z]+$', '/(foo|bar)\\.js$/');
    no('/usr/bin/', '/home/user/', '/abc/', '^hello', 'C:\\dir\\sub', '/(/', '/a/b\\d/');
  });

  it('CSV', () => {
    yes('csv', 'name,age,city\nAda,36,London\nLin,29,Oslo', 'a;b\n1;2', 'a\tb\n1\t2', 'id,name\n1,Ada\n2,Lin', 'x,"y,z",w\n1,"2,3",4');
    no('Hello, world', 'Hi, there.\nHow are you, today.\nFine, thanks.', 'one line,with commas,only', 'a,b\nc', 'a,b\nc,d,e');
  });

  it('XML', () => {
    yes('xml', '<?xml version="1.0"?><a><b>1</b></a>', '<note><to>Ann</to></note>', '<item id="1"/>');
    no('<html><body>x</body></html>', '<!DOCTYPE html><html></html>', '<b>bold', 'a < b and c > d', '<3', '<div>');
  });

  it('a number with units', () => {
    yes('units', '5 km', '12.5kg', '3,5 l', '72 °F', '60 mph', '100 MB', '2 hr');
    no('42', '5 apples', '5 kmx', 'km 5', '5 km and 6 mi', '10 PM', '1.2.3 km');
  });

  it('gives the first match for ambiguous text and null for empty text', () => {
    expect(detect('')).toBeNull();
    expect(detect('   \n ')).toBeNull();
    expect(detect('{"a":1}')).toBe('json');
  });

  it('splits a regex literal', () => {
    expect(splitRegex('/a+b/gi')).toEqual({ pattern: 'a+b', flags: 'gi' });
    expect(splitRegex('^a+$')).toEqual({ pattern: '^a+$', flags: '' });
    expect(splitRegex('plain')).toBeNull();
  });
});

describe('detect on huge or hostile input', () => {
  const time = (s: string) => { const t = performance.now(); const r = detect(s); return { r, ms: performance.now() - t }; };
  const big = 5_000_000;

  it('stays fast on big text of every shape', () => {
    const shapes: Record<string, string> = {
      a: 'a'.repeat(big),
      brace: '{'.repeat(big),
      bracket: '['.repeat(big) + ']'.repeat(big),
      tag: '<a>'.repeat(big / 3),
      lines: 'a,b\n'.repeat(big / 4),
      percent: '%41'.repeat(big / 3),
      spaces: 'rgb(1' + ' '.repeat(big) + '!',
      b64spaces: 'A'.repeat(20) + ' '.repeat(big) + '!',
      cron: '* '.repeat(big / 2),
      nested: '/(' + 'a+'.repeat(1000) + ')+$/',
      quotes: '"'.repeat(big),
    };
    for (const [name, s] of Object.entries(shapes)) expect(time(s).ms, name).toBeLessThan(500);
  });

  it('stays fast on short strings built to trigger backtracking', () => {
    const s = ['/' + '(a+)+'.repeat(60) + '$/', 'rgb(' + ' 1'.repeat(140) + '!', '1 '.repeat(140) + '!', '5' + ' '.repeat(290) + 'x', '1,'.repeat(140) + '!', '%'.repeat(290) + 'zz'];
    for (const x of s) expect(time(x).ms, x.slice(0, 20)).toBeLessThan(100);
  });

  it('judges large text by its start and end, never reading past the limit for the shape checks', () => {
    expect(detect('{"a":"' + 'x'.repeat(SCAN_LIMIT * 20) + '"}')).toBe('json');
    // Cut off, so not closed: no guess.
    expect(detect('{"a":"' + 'x'.repeat(SCAN_LIMIT * 20))).toBeNull();
    // Only the first characters of a long text decide the short shapes, so a long text is never a timestamp or a colour.
    expect(detect('x'.repeat(SCAN_LIMIT * 20) + '1700000000')).toBeNull();
    expect(detect('1700000000' + ' '.repeat(SCAN_LIMIT * 2) + 'x')).toBeNull();
  });
});
