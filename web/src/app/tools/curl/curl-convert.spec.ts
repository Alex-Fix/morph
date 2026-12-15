import { describe, expect, it } from 'vitest';
import { CurlError, SAMPLE, TARGETS, checkReq, emptyReq, generate, parseCurl, parseHeaderLines, tokenize } from './curl-convert';

describe('tokenize', () => {
  it('splits like a shell', () => {
    expect(tokenize(`curl -H 'A: b c' "x y" z\\ w`)).toEqual(['curl', '-H', 'A: b c', 'x y', 'z w']);
    expect(tokenize("curl \\\n  -s \\\n  url")).toEqual(['curl', '-s', 'url']);
    expect(tokenize("a $'x\\ny\\x41' b")).toEqual(['a', 'x\ny' + 'A', 'b']);
    expect(tokenize('a "q\\"r$" #c\n b')).toEqual(['a', 'q"r$', 'b']);
  });
  it('reports an open quote', () => {
    expect(() => tokenize("curl 'abc")).toThrow(CurlError);
    expect(() => tokenize('curl "abc')).toThrow(CurlError);
  });
});

describe('parseCurl', () => {
  it('reads the sample', () => {
    const r = parseCurl(SAMPLE);
    expect(r.method).toBe('POST');
    expect(r.url).toBe('https://api.example.com/users');
    expect(r.headers).toEqual([['Content-Type', 'application/json'], ['Authorization', 'Bearer YOUR_TOKEN']]);
    expect(r.body).toBe('{"name":"Ada","admin":false}');
  });
  it('defaults the method and adds the form content type', () => {
    expect(parseCurl('curl https://x.test').method).toBe('GET');
    const r = parseCurl('curl https://x.test -d a=1 -d b=2');
    expect(r.method).toBe('POST');
    expect(r.body).toBe('a=1&b=2');
    expect(r.headers).toEqual([['Content-Type', 'application/x-www-form-urlencoded']]);
    expect(parseCurl('curl -I https://x.test').method).toBe('HEAD');
  });
  it('understands grouped and attached short options and long options with =', () => {
    const r = parseCurl("curl -sSLk -XPUT -H'X-A: 1' --header=\"X-B: 2\" --url=https://x.test/p");
    expect(r.method).toBe('PUT');
    expect(r.follow && r.insecure).toBe(true);
    expect(r.headers).toEqual([['X-A', '1'], ['X-B', '2']]);
    expect(r.url).toBe('https://x.test/p');
  });
  it('handles --json, -u, -G with data, urlencoded data, cookies, agent', () => {
    const j = parseCurl(`curl --json '{"a":1}' https://x.test`);
    expect(j.method).toBe('POST');
    expect(j.headers).toEqual([['Content-Type', 'application/json'], ['Accept', 'application/json']]);
    expect(parseCurl('curl -u me:pw https://x.test').user).toBe('me:pw');
    expect(parseCurl('curl -G -d q=a https://x.test/s -d n=1').url).toBe('https://x.test/s?q=a&n=1');
    expect(parseCurl("curl --data-urlencode 'q=a b&c' https://x.test").body).toBe('q=a%20b%26c');
    const c = parseCurl("curl -b 'a=1; b=2' -A 'Me/1' -e https://r.test https://x.test");
    expect(c.headers).toEqual([['Cookie', 'a=1; b=2'], ['User-Agent', 'Me/1'], ['Referer', 'https://r.test']]);
  });
  it('reads multipart fields and files', () => {
    const r = parseCurl("curl -F 'name=Ada' -F 'pic=@a.png;type=image/png' https://x.test/up");
    expect(r.method).toBe('POST');
    expect(r.form).toEqual([{ name: 'name', value: 'Ada', file: false }, { name: 'pic', value: 'a.png', file: true }]);
    expect(r.body).toBeNull();
  });
  it('adds a scheme, ignores the leading prompt and keeps the first URL', () => {
    expect(parseCurl('$ curl example.com/x').url).toBe('https://example.com/x');
    expect(parseCurl('curl localhost:8080/x').url).toBe('http://localhost:8080/x');
    const r = parseCurl('curl https://a.test https://b.test');
    expect(r.url).toBe('https://a.test');
    expect(r.notes.length).toBe(1);
  });
  it('notes what it cannot carry over', () => {
    expect(parseCurl('curl -d @body.json https://x.test').notes[0]).toMatch(/file/);
    expect(parseCurl('curl --proxy http://p https://x.test').notes[0]).toMatch(/proxy/i);
  });
  it('rejects things that are not a curl command', () => {
    expect(() => parseCurl('')).toThrow(CurlError);
    expect(() => parseCurl('wget https://x.test')).toThrow(/start with curl/);
    expect(() => parseCurl('curl -X POST')).toThrow(/No URL/);
    expect(() => parseCurl('curl -H')).toThrow(/missing its value/);
    expect(() => parseCurl('curl -X "po st" https://x.test')).toThrow(CurlError);
  });
  it('does not hang or run on hostile input', () => {
    expect(() => parseCurl('curl ' + "'".repeat(100001))).not.toThrow(RangeError);
    expect(parseCurl('curl ' + '-s '.repeat(20000) + 'https://x.test').url).toBe('https://x.test');
  });
});

describe('generate', () => {
  const r = parseCurl(SAMPLE);
  it('writes fetch', () => {
    const t = generate(r, 'fetch');
    expect(t).toContain('fetch("https://api.example.com/users", {');
    expect(t).toContain('method: "POST"');
    expect(t).toContain('"Authorization": "Bearer YOUR_TOKEN"');
    expect(t).toContain('JSON.stringify({"name":"Ada","admin":false})');
  });
  it('writes axios, python, httpie, go and curl', () => {
    expect(generate(r, 'axios')).toContain("method: \"post\"");
    expect(generate(r, 'python')).toContain("requests.request(\n    'POST'");
    expect(generate(r, 'httpie')).toContain("printf %s '{\"name\":\"Ada\",\"admin\":false}' | http");
    expect(generate(r, 'go')).toContain('http.NewRequest("POST", "https://api.example.com/users", strings.NewReader(');
    const back = generate(r, 'curl');
    expect(back).toContain("'https://api.example.com/users'");
    expect(parseCurl(back).body).toBe(r.body);
  });
  it('round-trips through curl for every field', () => {
    const src = parseCurl("curl -L -k -u a:b -H 'X-A: it'\\''s' -X PATCH --data-raw 'x=\"1\"' https://x.test/p?q=1");
    const again = parseCurl(generate(src, 'curl'));
    expect(again).toEqual(src);
  });
  it('quotes hostile text in every target', () => {
    const evil = parseCurl(`curl -H 'X: a"b\\c' -d $'q\\n\\'; rm -rf /' https://x.test`);
    for (const t of TARGETS) expect(generate(evil, t), t).toBeTruthy();
    expect(generate(evil, 'python')).toContain("\\n\\'; rm -rf /");
    expect(generate(evil, 'fetch')).toContain('\\n');
  });
  it('handles forms, basic auth, insecure and no-follow', () => {
    const f = parseCurl("curl -u me:pw -k -F a=1 -F f=@x.png https://x.test/up");
    expect(generate(f, 'fetch')).toContain('new FormData()');
    expect(generate(f, 'fetch')).toContain('"Authorization": "Basic bWU6cHc="');
    expect(generate(f, 'python')).toContain("files={'f': open('x.png', 'rb')}");
    expect(generate(f, 'python')).toContain('verify=False');
    expect(generate(f, 'httpie')).toContain('--form');
    expect(generate(f, 'go')).toContain('InsecureSkipVerify');
  });
  it('writes GET without extras', () => {
    const g = parseCurl('curl -L https://x.test');
    expect(generate(parseCurl('curl https://x.test'), 'fetch')).toBe('fetch("https://x.test", {\n  redirect: "manual",\n})\n  .then((res) => res.text())\n  .then(console.log);');
    expect(generate(g, 'fetch')).toBe('fetch("https://x.test")\n  .then((res) => res.text())\n  .then(console.log);');
    expect(generate(g, 'curl')).toBe("curl -L 'https://x.test'");
  });
});

describe('builder helpers', () => {
  it('reads header lines', () => {
    expect(parseHeaderLines('A: 1\n\nbad\nB:  two words \r\n: x')).toEqual([['A', '1'], ['B', 'two words']]);
  });
  it('checks the request', () => {
    const r = emptyReq();
    expect(() => checkReq(r)).toThrow(/Type a URL/);
    r.url = 'ftp://x';
    expect(() => checkReq(r)).toThrow(/http/);
    r.url = 'https://x.test';
    expect(() => checkReq(r)).not.toThrow();
  });
});
