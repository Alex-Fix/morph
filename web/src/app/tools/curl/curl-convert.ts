/** Turns a curl command into code for other clients (and the other way round). Pure functions: nothing here sends a request. */

export class CurlError extends Error {}

export interface FormField { name: string; value: string; file: boolean }

export interface Req {
  method: string;
  url: string;
  headers: [string, string][];
  /** Raw body text, or null. */
  body: string | null;
  /** Multipart fields from -F. */
  form: FormField[];
  /** user:password from -u. */
  user: string | null;
  insecure: boolean;
  follow: boolean;
  /** Things in the command that the output could not carry over. */
  notes: string[];
}

export type Target = 'curl' | 'fetch' | 'axios' | 'python' | 'httpie' | 'go';
export const TARGETS: readonly Target[] = ['fetch', 'axios', 'python', 'httpie', 'go', 'curl'];

export const MAX_INPUT = 200_000;

export const emptyReq = (): Req => ({ method: 'GET', url: '', headers: [], body: null, form: [], user: null, insecure: false, follow: false, notes: [] });

/** Splits a command line like a POSIX shell: quotes, backslashes, $'..' strings and line continuations. */
export function tokenize(src: string): string[] {
  const out: string[] = [];
  let cur = '';
  let has = false;
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '\\' && (src[i + 1] === '\n' || (src[i + 1] === '\r' && src[i + 2] === '\n'))) { i += src[i + 1] === '\r' ? 3 : 2; continue; }
    if (/\s/.test(c)) { if (has) { out.push(cur); cur = ''; has = false; } i++; continue; }
    if (c === '#' && !has) { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '\\') { if (i + 1 < n) { cur += src[i + 1]; has = true; } i += 2; continue; }
    if (c === "'") {
      const end = src.indexOf("'", i + 1);
      if (end < 0) throw new CurlError('A quote is not closed.');
      cur += src.slice(i + 1, end); has = true; i = end + 1; continue;
    }
    if (c === '$' && src[i + 1] === "'") {
      i += 2; has = true;
      for (;;) {
        if (i >= n) throw new CurlError('A quote is not closed.');
        const d = src[i];
        if (d === "'") { i++; break; }
        if (d === '\\' && i + 1 < n) {
          const e = src[i + 1];
          const map: Record<string, string> = { n: '\n', t: '\t', r: '\r', '\\': '\\', "'": "'", '"': '"' };
          if (e in map) { cur += map[e]; i += 2; continue; }
          if (e === 'x' && /^[0-9a-fA-F]{1,2}/.test(src.slice(i + 2, i + 4))) { const h = /^[0-9a-fA-F]{1,2}/.exec(src.slice(i + 2, i + 4))![0]; cur += String.fromCharCode(parseInt(h, 16)); i += 2 + h.length; continue; }
          cur += e; i += 2; continue;
        }
        cur += d; i++;
      }
      continue;
    }
    if (c === '"') {
      i++; has = true;
      for (;;) {
        if (i >= n) throw new CurlError('A quote is not closed.');
        const d = src[i];
        if (d === '"') { i++; break; }
        if (d === '\\' && i + 1 < n && '"\\$`\n'.includes(src[i + 1])) { if (src[i + 1] !== '\n') cur += src[i + 1]; i += 2; continue; }
        cur += d; i++;
      }
      continue;
    }
    cur += c; has = true; i++;
  }
  if (has) out.push(cur);
  return out;
}

const SHORT_WITH_VALUE = new Set(['X', 'H', 'd', 'u', 'F', 'A', 'e', 'b', 'o', 'm', 'x', 'w', 'T', 'c', 'K', 'E', 'D', 'r', 'y', 'Y', 'z', 'C', 'Q', 'U']);
const LONG_WITH_VALUE = new Set(['request', 'header', 'data', 'data-raw', 'data-binary', 'data-ascii', 'data-urlencode', 'json', 'user', 'form', 'form-string', 'user-agent', 'referer', 'cookie', 'output', 'max-time', 'proxy', 'write-out', 'upload-file', 'cookie-jar', 'config', 'cert', 'key', 'cacert', 'connect-timeout', 'retry', 'url', 'resolve', 'range', 'dump-header', 'oauth2-bearer', 'proxy-user', 'limit-rate', 'interface', 'cert-type', 'capath', 'netrc-file', 'aws-sigv4', 'compressed-ssh']);
const FLAGS_NOTED: Record<string, string> = { proxy: 'A proxy is not carried over.', cert: 'Client certificates are not carried over.', key: 'Client certificates are not carried over.', cacert: 'A custom CA file is not carried over.', 'max-time': 'The time limit is not carried over.', retry: 'Retries are not carried over.', 'upload-file': 'Uploading a file with -T is not carried over.', 'oauth2-bearer': '', 'aws-sigv4': 'AWS signing is not carried over.' };

const b64 = (s: string): string => {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
};

function urlEncodeData(item: string): string {
  // name=content, =content, content, name@file
  const eq = item.indexOf('=');
  if (eq < 0) return encodeURIComponent(item);
  const name = item.slice(0, eq);
  const val = encodeURIComponent(item.slice(eq + 1));
  return name ? `${name}=${val}` : val;
}

/** Reads a curl command. Throws CurlError when it is not one. */
export function parseCurl(src: string): Req {
  if (src.length > MAX_INPUT) throw new CurlError('That is too large for this page.');
  let toks = tokenize(src);
  if (!toks.length) throw new CurlError('Paste a curl command.');
  if (toks[0] === '$' || toks[0] === '>') toks = toks.slice(1);
  if (!/^(curl|curl\.exe)$/i.test(toks[0] ?? '')) throw new CurlError('The command should start with curl.');
  const r = emptyReq();
  let method: string | null = null;
  const data: string[] = [];
  let dataIsJson = false;
  let getMode = false;
  let head = false;
  const urls: string[] = [];
  const note = (m: string) => { if (m && !r.notes.includes(m)) r.notes.push(m); };

  const setHeader = (raw: string) => {
    const i = raw.indexOf(':');
    if (i < 0) { if (raw.endsWith(';')) return; note('A header without a colon was skipped.'); return; }
    const name = raw.slice(0, i).trim();
    const value = raw.slice(i + 1).trim();
    if (!name) return;
    if (value === '' && raw.trimEnd().endsWith(';')) return; // "Name;" sends an empty header; skip it
    r.headers = r.headers.filter(([k]) => k.toLowerCase() !== name.toLowerCase() || name.toLowerCase() === 'cookie');
    r.headers.push([name, value]);
  };

  const apply = (opt: string, val: string | null) => {
    switch (opt) {
      case 'X': case 'request': method = (val ?? '').toUpperCase(); break;
      case 'H': case 'header': setHeader(val ?? ''); break;
      case 'd': case 'data': case 'data-ascii': case 'data-raw': case 'data-binary':
        if (val !== null && val.startsWith('@') && opt !== 'data-raw') note('A file given with @ cannot be read here; its name is shown instead of its content.');
        data.push(val ?? ''); break;
      case 'data-urlencode': data.push(urlEncodeData(val ?? '')); break;
      case 'json': data.push(val ?? ''); dataIsJson = true; break;
      case 'u': case 'user': r.user = val ?? ''; break;
      case 'F': case 'form': case 'form-string': {
        const v = val ?? '';
        const eq = v.indexOf('=');
        if (eq < 0) { note('A form field without "=" was skipped.'); break; }
        const name = v.slice(0, eq);
        let value = v.slice(eq + 1);
        const file = opt !== 'form-string' && value.startsWith('@');
        if (file) value = value.slice(1).replace(/;.*$/, '');
        else if (opt !== 'form-string') value = value.replace(/;type=[^;]*$/, '');
        r.form.push({ name, value, file });
        break;
      }
      case 'A': case 'user-agent': setHeader(`User-Agent: ${val ?? ''}`); break;
      case 'e': case 'referer': setHeader(`Referer: ${val ?? ''}`); break;
      case 'b': case 'cookie': if ((val ?? '').includes('=')) r.headers.push(['Cookie', val ?? '']); else note('A cookie file is not carried over.'); break;
      case 'G': case 'get': getMode = true; break;
      case 'I': case 'head': head = true; break;
      case 'L': case 'location': r.follow = true; break;
      case 'k': case 'insecure': r.insecure = true; break;
      case 'compressed': setHeader('Accept-Encoding: gzip, deflate, br'); break;
      case 'url': if (val) urls.push(val); break;
      case 'x': note(FLAGS_NOTED['proxy']); break;
      case 'm': note(FLAGS_NOTED['max-time']); break;
      case 'T': note(FLAGS_NOTED['upload-file']); break;
      case 'E': note(FLAGS_NOTED['cert']); break;
      default: if (FLAGS_NOTED[opt]) note(FLAGS_NOTED[opt]); break;
    }
  };

  for (let i = 1; i < toks.length; i++) {
    const t = toks[i];
    if (t === '--') { urls.push(...toks.slice(i + 1)); break; }
    if (t.startsWith('--')) {
      const eq = t.indexOf('=');
      const name = eq > 0 ? t.slice(2, eq) : t.slice(2);
      if (LONG_WITH_VALUE.has(name)) {
        let val: string | null = eq > 0 ? t.slice(eq + 1) : null;
        if (val === null) { if (i + 1 >= toks.length) throw new CurlError('An option is missing its value.'); val = toks[++i]; }
        apply(name, val);
      } else apply(name, null);
      continue;
    }
    if (t.length > 1 && t[0] === '-') {
      // Short options can be grouped (-sSL) and the last one may take the rest (-XPOST, -H'..' is already one token).
      for (let j = 1; j < t.length; j++) {
        const c = t[j];
        if (SHORT_WITH_VALUE.has(c)) {
          let val = t.slice(j + 1);
          if (val === '') { if (i + 1 >= toks.length) throw new CurlError('An option is missing its value.'); val = toks[++i]; }
          apply(c, val);
          break;
        }
        apply(c, null);
      }
      continue;
    }
    urls.push(t);
  }

  if (!urls.length) throw new CurlError('No URL was found in the command.');
  if (urls.length > 1) note('Only the first URL is converted.');
  let url = urls[0];
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) url = (/^(localhost|127\.|\[::1\])/i.test(url) ? 'http://' : 'https://') + url;

  let body: string | null = data.length ? (dataIsJson ? data[data.length - 1] : data.join('&')) : null;
  if (dataIsJson) {
    if (!r.headers.some(([k]) => k.toLowerCase() === 'content-type')) r.headers.push(['Content-Type', 'application/json']);
    if (!r.headers.some(([k]) => k.toLowerCase() === 'accept')) r.headers.push(['Accept', 'application/json']);
  } else if (body !== null && r.form.length === 0 && !r.headers.some(([k]) => k.toLowerCase() === 'content-type')) {
    r.headers.push(['Content-Type', 'application/x-www-form-urlencoded']);
  }
  if (getMode && body !== null) { url += (url.includes('?') ? '&' : '?') + body; body = null; }
  r.url = url;
  r.body = r.form.length ? null : body;
  r.method = method ?? (head ? 'HEAD' : r.body !== null || r.form.length ? 'POST' : 'GET');
  if (r.form.length && body !== null) note('Both -F and -d were given; the form is used.');
  if (!/^[A-Z]+$/.test(r.method)) throw new CurlError('The request method should be a word such as GET or POST.');
  return r;
}

/** Reads "Name: value" lines. */
export function parseHeaderLines(text: string): [string, string][] {
  const out: [string, string][] = [];
  for (const line of text.split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i <= 0) continue;
    const name = line.slice(0, i).trim();
    if (name) out.push([name, line.slice(i + 1).trim()]);
  }
  return out;
}

const hasHeader = (r: Req, name: string) => r.headers.some(([k]) => k.toLowerCase() === name);
const allHeaders = (r: Req): [string, string][] => (r.user !== null ? [...r.headers, ['Authorization', 'Basic ' + b64(r.user)]] : r.headers);
const looksJson = (s: string | null) => { if (s === null) return false; try { JSON.parse(s); return true; } catch { return false; } };

const sq = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
const js = (s: string) => JSON.stringify(s).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const py = (s: string) => {
  const e = s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t');
  return `'${e}'`;
};
const go = (s: string) => JSON.stringify(s);

function toCurl(r: Req): string {
  const parts = ['curl'];
  if (r.insecure) parts.push('-k');
  if (r.follow) parts.push('-L');
  const implicit = r.method === 'GET' && r.body === null && r.form.length === 0 ? true : r.method === 'POST' && (r.body !== null || r.form.length > 0);
  if (r.method === 'HEAD') parts.push('-I');
  else if (!implicit) parts.push('-X ' + r.method);
  parts.push(sq(r.url));
  const first = parts.join(' ');
  parts.length = 0;
  for (const [k, v] of r.headers) parts.push('-H ' + sq(`${k}: ${v}`));
  if (r.user !== null) parts.push('-u ' + sq(r.user));
  for (const f of r.form) parts.push('-F ' + sq(`${f.name}=${f.file ? '@' : ''}${f.value}`));
  if (r.body !== null) parts.push('--data-raw ' + sq(r.body));
  return [first, ...parts].join(' \\\n  ');
}

function toFetch(r: Req): string {
  const opts: string[] = [];
  const pre: string[] = [];
  if (r.method !== 'GET') opts.push(`  method: ${js(r.method)},`);
  const h = allHeaders(r);
  if (r.form.length) {
    pre.push('const form = new FormData();');
    for (const f of r.form) pre.push(f.file ? `form.append(${js(f.name)}, fileInput.files[0]); // ${f.value}` : `form.append(${js(f.name)}, ${js(f.value)});`);
    pre.push('');
  }
  if (h.length) opts.push('  headers: {\n' + h.map(([k, v]) => `    ${js(k)}: ${js(v)},`).join('\n') + '\n  },');
  if (!r.follow) opts.push('  redirect: "manual",');
  if (r.form.length) opts.push('  body: form,');
  else if (r.body !== null) opts.push(`  body: ${looksJson(r.body) && /\{|\[/.test(r.body.trim()[0] ?? '') && r.body.length < 400 && !r.body.includes('\n') ? `JSON.stringify(${r.body.trim()})` : js(r.body)},`);
  const call = opts.length ? `fetch(${js(r.url)}, {\n${opts.join('\n')}\n})` : `fetch(${js(r.url)})`;
  return `${pre.join('\n')}${pre.length ? '\n' : ''}${call}\n  .then((res) => res.text())\n  .then(console.log);`;
}

function toAxios(r: Req): string {
  const o: string[] = [`  method: ${js(r.method.toLowerCase())},`, `  url: ${js(r.url)},`];
  const pre: string[] = [];
  const h = allHeaders(r).filter(([k]) => !r.form.length || k.toLowerCase() !== 'content-type');
  if (r.form.length) {
    pre.push('const form = new FormData();');
    for (const f of r.form) pre.push(f.file ? `form.append(${js(f.name)}, fileInput.files[0]); // ${f.value}` : `form.append(${js(f.name)}, ${js(f.value)});`);
    pre.push('');
  }
  if (h.length) o.push('  headers: {\n' + h.map(([k, v]) => `    ${js(k)}: ${js(v)},`).join('\n') + '\n  },');
  if (r.form.length) o.push('  data: form,');
  else if (r.body !== null) o.push(`  data: ${looksJson(r.body) && /^\s*[{[]/.test(r.body) && !r.body.includes('\n') && r.body.length < 400 ? r.body.trim() : js(r.body)},`);
  if (r.follow) o.push('  maxRedirects: 5,'); else o.push('  maxRedirects: 0,');
  return `import axios from 'axios';\n\n${pre.join('\n')}${pre.length ? '\n' : ''}axios({\n${o.join('\n')}\n}).then((res) => console.log(res.data));`;
}

function toPython(r: Req): string {
  const a: string[] = [`${py(r.method)}`, py(r.url)];
  const h = r.headers.filter(([k]) => !r.form.length || k.toLowerCase() !== 'content-type');
  if (h.length) a.push('headers={\n' + h.map(([k, v]) => `        ${py(k)}: ${py(v)},`).join('\n') + '\n    }');
  if (r.user !== null) { const i = r.user.indexOf(':'); a.push(`auth=(${py(i < 0 ? r.user : r.user.slice(0, i))}, ${py(i < 0 ? '' : r.user.slice(i + 1))})`); }
  if (r.form.length) {
    const plain = r.form.filter((f) => !f.file), files = r.form.filter((f) => f.file);
    if (plain.length) a.push('data={' + plain.map((f) => `${py(f.name)}: ${py(f.value)}`).join(', ') + '}');
    if (files.length) a.push('files={' + files.map((f) => `${py(f.name)}: open(${py(f.value)}, 'rb')`).join(', ') + '}');
  } else if (r.body !== null) a.push(`data=${py(r.body)}`);
  if (r.insecure) a.push('verify=False');
  if (!r.follow) a.push('allow_redirects=False');
  return `import requests\n\nres = requests.request(\n    ${a.join(',\n    ')},\n)\nprint(res.text)`;
}

function toHttpie(r: Req): string {
  const parts = ['http'];
  if (r.form.length) parts.push('--form');
  if (r.insecure) parts.push('--verify=no');
  if (r.follow) parts.push('--follow');
  if (r.user !== null) parts.push('-a ' + sq(r.user));
  parts.push(r.method, sq(r.url));
  for (const [k, v] of r.headers) if (!(r.form.length && k.toLowerCase() === 'content-type')) parts.push(sq(`${k}:${v}`));
  for (const f of r.form) parts.push(sq(`${f.name}${f.file ? '@' : '='}${f.value}`));
  const cmd = parts.join(' \\\n  ');
  if (r.body !== null) return `printf %s ${sq(r.body)} | ${cmd}`;
  return cmd;
}

function toGo(r: Req): string {
  const lines: string[] = [];
  const h = allHeaders(r).filter(([k]) => !r.form.length || k.toLowerCase() !== 'content-type');
  const imports = ['"fmt"', '"io"', '"net/http"'];
  if (r.body !== null) imports.push('"strings"');
  if (r.form.length) imports.push('"bytes"', '"mime/multipart"');
  if (r.insecure) imports.push('"crypto/tls"');
  lines.push('package main', '', 'import (', ...imports.sort().map((i) => '\t' + i), ')', '', 'func main() {');
  let bodyExpr = 'nil';
  if (r.form.length) {
    lines.push('\tvar buf bytes.Buffer', '\tw := multipart.NewWriter(&buf)');
    for (const f of r.form) lines.push(f.file ? `\t// ${go(f.name)}: attach the file ${go(f.value)} with w.CreateFormFile` : `\tw.WriteField(${go(f.name)}, ${go(f.value)})`);
    lines.push('\tw.Close()');
    bodyExpr = '&buf';
  } else if (r.body !== null) bodyExpr = `strings.NewReader(${go(r.body)})`;
  lines.push(`\treq, err := http.NewRequest(${go(r.method)}, ${go(r.url)}, ${bodyExpr})`, '\tif err != nil {', '\t\tpanic(err)', '\t}');
  if (r.form.length) lines.push('\treq.Header.Set("Content-Type", w.FormDataContentType())');
  for (const [k, v] of h) lines.push(`\treq.Header.Add(${go(k)}, ${go(v)})`);
  const client = r.insecure || !r.follow ? ['\tclient := &http.Client{'] : null;
  if (client) {
    if (r.insecure) client.push('\t\tTransport: &http.Transport{TLSClientConfig: &tls.Config{InsecureSkipVerify: true}},');
    if (!r.follow) client.push('\t\tCheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },');
    client.push('\t}');
    lines.push(...client);
  }
  lines.push(`\tres, err := ${client ? 'client' : 'http.DefaultClient'}.Do(req)`, '\tif err != nil {', '\t\tpanic(err)', '\t}', '\tdefer res.Body.Close()', '\tout, _ := io.ReadAll(res.Body)', '\tfmt.Println(string(out))', '}');
  return lines.join('\n');
}

export function generate(r: Req, target: Target): string {
  switch (target) {
    case 'curl': return toCurl(r);
    case 'fetch': return toFetch(r);
    case 'axios': return toAxios(r);
    case 'python': return toPython(r);
    case 'httpie': return toHttpie(r);
    case 'go': return toGo(r);
  }
}

/** Fixes things the generators rely on: a URL that can be sent and a known method. */
export function checkReq(r: Req): void {
  if (!r.url.trim()) throw new CurlError('Type a URL.');
  if (!/^https?:\/\//i.test(r.url.trim())) throw new CurlError('The URL should start with http:// or https://.');
  if (!/^[A-Z]+$/.test(r.method)) throw new CurlError('The request method should be a word such as GET or POST.');
}

export const SAMPLE = `curl -X POST 'https://api.example.com/users' \\
  -H 'Content-Type: application/json' \\
  -H 'Authorization: Bearer YOUR_TOKEN' \\
  -d '{"name":"Ada","admin":false}'`;
