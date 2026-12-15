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
      let bytes: number[] = [];
      const flush = () => { if (bytes.length) { cur += new TextDecoder().decode(new Uint8Array(bytes)); bytes = []; } };
      for (;;) {
        if (i >= n) throw new CurlError('A quote is not closed.');
        const d = src[i];
        if (d === "'") { flush(); i++; break; }
        if (d === '\\' && i + 1 < n) {
          const e = src[i + 1];
          const map: Record<string, string> = { n: '\n', t: '\t', r: '\r', a: '\x07', b: '\b', f: '\f', v: '\v', e: '\x1b', '\\': '\\', "'": "'", '"': '"' };
          const hex = /^[0-9a-fA-F]{1,2}/.exec(src.slice(i + 2, i + 4));
          const uni = /^[0-9a-fA-F]{1,8}/.exec(src.slice(i + 2, i + 2 + (e === 'u' ? 4 : 8)));
          const oct = /^[0-7]{1,3}/.exec(src.slice(i + 1, i + 4));
          if (e === 'x' && hex) { bytes.push(parseInt(hex[0], 16)); i += 2 + hex[0].length; continue; }
          if ((e === 'u' || e === 'U') && uni) { flush(); const cp = parseInt(uni[0], 16); cur += cp <= 0x10ffff ? String.fromCodePoint(cp) : ''; i += 2 + uni[0].length; continue; }
          if (oct) { bytes.push(parseInt(oct[0], 8) & 255); i += 1 + oct[0].length; continue; }
          flush();
          cur += e in map ? map[e] : '\\' + e; i += 2; continue;
        }
        flush();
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

const SHORT_WITH_VALUE = new Set(['X', 'H', 'd', 'u', 'F', 'A', 'e', 'b', 'o', 'm', 'x', 'w', 'T', 'c', 'K', 'E', 'D', 'r', 'y', 'Y', 'z', 'C', 'Q', 'U', 'P', 't']);
/** Long options that take a value (from curl's option list). The value must not be mistaken for the URL. */
const LONG_WITH_VALUE = new Set(('abstract-unix-socket alt-svc aws-sigv4 cacert capath cert cert-type ciphers config connect-timeout connect-to continue-at cookie cookie-jar create-file-mode crlfile curves data data-ascii data-binary data-raw data-urlencode delegation dns-interface dns-ipv4-addr dns-ipv6-addr dns-servers doh-url dump-header egd-file engine ech etag-compare etag-save expect100-timeout form form-string ftp-account ftp-alternative-to-user ftp-method ftp-port ftp-ssl-ccc-mode happy-eyeballs-timeout-ms haproxy-clientip header hostpubmd5 hostpubsha256 hsts interface ipfs-gateway json keepalive-time key key-type krb libcurl limit-rate local-port login-options mail-auth mail-from mail-rcpt max-filesize max-redirs max-time netrc-file noproxy oauth2-bearer output output-dir parallel-max pass pinnedpubkey preproxy proto proto-default proto-redir proxy proxy-cacert proxy-capath proxy-cert proxy-cert-type proxy-ciphers proxy-crlfile proxy-header proxy-key proxy-key-type proxy-pass proxy-pinnedpubkey proxy-service-name proxy-tls13-ciphers proxy-tlsauthtype proxy-tlspassword proxy-tlsuser proxy-user pubkey quote random-file range rate referer request request-target resolve retry retry-delay retry-max-time sasl-authzid service-name socks4 socks4a socks5 socks5-hostname socks5-gssapi-service speed-limit speed-time stderr telnet-option tftp-blksize time-cond tls-max tls13-ciphers tlsauthtype tlspassword tlsuser trace trace-ascii trace-config unix-socket upload-file url url-query user user-agent variable write-out').split(' '));
const LONG_FLAGS = new Set(('anyauth append basic compressed compressed-ssh create-dirs crlf digest disable disable-eprt disable-epsv fail fail-early fail-with-body false-start get globoff head help http1.0 http1.1 http2 http2-prior-knowledge http3 include insecure ipv4 ipv6 junk-session-cookies list-only location location-trusted manual negotiate netrc netrc-optional next no-alpn no-buffer no-keepalive no-npn no-progress-meter no-sessionid ntlm parallel path-as-is post301 post302 post303 progress-bar proxy-anyauth proxy-basic proxy-digest proxy-insecure proxy-negotiate proxy-ntlm proxytunnel raw remote-name remote-name-all remote-header-name remote-time retry-connrefused retry-all-errors show-error silent ssl ssl-reqd tcp-fastopen tcp-nodelay tr-encoding trace-time use-ascii verbose version').split(' '));
const KNOWN_LONG = [...LONG_WITH_VALUE, ...LONG_FLAGS];
const NOTED: Record<string, string> = { proxy: 'A proxy is not carried over.', preproxy: 'A proxy is not carried over.', cert: 'Client certificates are not carried over.', key: 'Client certificates are not carried over.', cacert: 'A custom CA file is not carried over.', 'max-time': 'The time limit is not carried over.', 'connect-timeout': 'The time limit is not carried over.', retry: 'Retries are not carried over.', 'upload-file': 'Uploading a file with -T is not carried over.', 'aws-sigv4': 'AWS signing is not carried over.', digest: 'Digest authentication is not carried over.', ntlm: 'NTLM authentication is not carried over.', negotiate: 'Negotiate authentication is not carried over.', anyauth: 'The authentication method is not carried over.' };
const SHORT_NAMES: Record<string, string> = { x: 'proxy', m: 'max-time', T: 'upload-file', E: 'cert' };

/** curl accepts any unique start of an option name (--hea, --data-bin). */
function resolveLong(name: string): string {
  if (LONG_WITH_VALUE.has(name) || LONG_FLAGS.has(name)) return name;
  if (name.startsWith('no-') && LONG_FLAGS.has(name.slice(3))) return name;
  const hits = KNOWN_LONG.filter((k) => k.startsWith(name));
  return hits.length === 1 ? hits[0] : name;
}

const b64 = (s: string): string => {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
};

const pct = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());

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
  const jsonParts: string[] = [];
  let getMode = false;
  let head = false;
  const urls: string[] = [];
  const headers = new Map<string, [string, string]>();
  const cookies: string[] = [];
  let bearer: string | null = null;
  const note = (m: string) => { if (m && !r.notes.includes(m)) r.notes.push(m); };

  const setHeader = (raw: string) => {
    const i = raw.indexOf(':');
    if (i < 0) {
      if (raw.endsWith(';')) { const n = raw.slice(0, -1).trim(); if (n) headers.set(n.toLowerCase(), [n, '']); return; }
      note('A header without a colon was skipped.');
      return;
    }
    const name = raw.slice(0, i).trim();
    const value = raw.slice(i + 1).trim();
    if (!name) return;
    const key = name.toLowerCase();
    if (value === '') { headers.delete(key); note('A header with an empty value removes that header in curl, so it was left out.'); return; }
    headers.delete(key);
    headers.set(key, [name, value]);
  };

  const apply = (opt: string, val: string | null) => {
    switch (opt) {
      case 'X': case 'request': method = val ?? ''; break;
      case 'H': case 'header': setHeader(val ?? ''); break;
      case 'd': case 'data': case 'data-ascii': case 'data-raw': case 'data-binary':
        if (val !== null && val.startsWith('@') && opt !== 'data-raw') note('A file given with @ cannot be read here; its name is shown instead of its content.');
        data.push(val ?? ''); break;
      case 'data-urlencode': {
        const v = val ?? '';
        const eq = v.indexOf('=');
        if (eq < 0) { if (v.startsWith('@') || v.includes('@')) note('A file given with @ cannot be read here; its name is shown instead of its content.'); data.push(pct(v)); break; }
        const name = v.slice(0, eq);
        data.push((name ? name + '=' : '') + pct(v.slice(eq + 1)));
        break;
      }
      case 'json':
        if ((val ?? '').startsWith('@')) note('A file given with @ cannot be read here; its name is shown instead of its content.');
        jsonParts.push(val ?? ''); data.push(val ?? ''); break;
      case 'u': case 'user': r.user = val ?? ''; break;
      case 'oauth2-bearer': bearer = val ?? ''; break;
      case 'F': case 'form': case 'form-string': {
        const v = val ?? '';
        const eq = v.indexOf('=');
        if (eq < 0) { note('A form field without "=" was skipped.'); break; }
        const name = v.slice(0, eq);
        let value = v.slice(eq + 1);
        let file = false;
        if (opt !== 'form-string') {
          if (value.startsWith('<')) { note('A file given with @ cannot be read here; its name is shown instead of its content.'); value = value.slice(1); }
          else file = value.startsWith('@');
          if (file) value = value.slice(1);
          value = value.replace(/(;(type|filename|headers)=("[^"]*"|[^;]*))+$/, '');
          if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
        }
        r.form.push({ name, value, file });
        break;
      }
      case 'A': case 'user-agent': setHeader(`User-Agent: ${val ?? ''}`); break;
      case 'e': case 'referer': setHeader(`Referer: ${val ?? ''}`); break;
      case 'b': case 'cookie': if ((val ?? '').includes('=')) cookies.push(val ?? ''); else note('A cookie file is not carried over.'); break;
      case 'G': case 'get': getMode = true; break;
      case 'I': case 'head': head = true; break;
      case 'L': case 'location': case 'location-trusted': r.follow = true; break;
      case 'k': case 'insecure': r.insecure = true; break;
      case 'compressed': if (!headers.has('accept-encoding')) setHeader('Accept-Encoding: gzip, deflate, br'); break;
      case 'url': if (val) urls.push(val); break;
      default: {
        const n = NOTED[SHORT_NAMES[opt] ?? opt];
        if (n) note(n);
        else if (opt.length > 1 && !LONG_WITH_VALUE.has(opt) && !LONG_FLAGS.has(opt) && !(opt.startsWith('no-') && LONG_FLAGS.has(opt.slice(3)))) note('An option that is not supported here was ignored.');
      }
    }
  };

  for (let i = 1; i < toks.length; i++) {
    const t = toks[i];
    if (t === '--') { urls.push(...toks.slice(i + 1)); break; }
    if (t.startsWith('--')) {
      const eq = t.indexOf('=');
      const name = resolveLong(eq > 0 ? t.slice(2, eq) : t.slice(2));
      if (LONG_WITH_VALUE.has(name)) {
        let val: string | null = eq > 0 ? t.slice(eq + 1) : null;
        if (val === null) { if (i + 1 >= toks.length) throw new CurlError('An option is missing its value.'); val = toks[++i]; }
        apply(name, val);
      } else apply(name, null);
      continue;
    }
    if (t.length > 1 && t[0] === '-') {
      // Short options can be grouped (-sSL) and the last one may take the rest (-XPOST).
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
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) { note('No scheme was given, so http:// was assumed, as curl does.'); url = 'http://' + url; }

  const onlyJson = jsonParts.length > 0 && jsonParts.length === data.length;
  if (jsonParts.length > 0 && !onlyJson) note('Both --json and -d were given; the pieces are joined with &.');
  let body: string | null = data.length ? (onlyJson ? jsonParts.join('') : data.join('&')) : null;
  if (getMode && body !== null) {
    const hash = url.indexOf('#');
    const base = hash < 0 ? url : url.slice(0, hash);
    url = base + (base.includes('?') ? '&' : '?') + body + (hash < 0 ? '' : url.slice(hash));
    body = null;
  }
  if (jsonParts.length > 0 && body !== null) {
    if (!headers.has('content-type')) headers.set('content-type', ['Content-Type', 'application/json']);
    if (!headers.has('accept')) headers.set('accept', ['Accept', 'application/json']);
  } else if (body !== null && r.form.length === 0 && !headers.has('content-type')) {
    headers.set('content-type', ['Content-Type', 'application/x-www-form-urlencoded']);
  }
  if (bearer !== null && !headers.has('authorization')) headers.set('authorization', ['Authorization', 'Bearer ' + bearer]);
  r.headers = [...headers.values()];
  if (cookies.length) r.headers.push(['Cookie', cookies.join('; ')]);
  r.url = url;
  r.body = r.form.length ? null : body;
  r.method = method ?? (head ? 'HEAD' : r.body !== null || r.form.length ? 'POST' : 'GET');
  if (r.form.length && body !== null) note('Both -F and -d were given; the form is used.');
  if (!/^[A-Za-z]+$/.test(r.method)) throw new CurlError('The request method should be a word such as GET or POST.');
  if ((r.method.toUpperCase() === 'GET' || r.method.toUpperCase() === 'HEAD') && (r.body !== null || r.form.length)) note('fetch and axios cannot send a body with GET or HEAD.');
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
const allHeaders = (r: Req): [string, string][] => (r.user !== null && !hasHeader(r, 'authorization') ? [...r.headers, ['Authorization', 'Basic ' + b64(r.user.includes(':') ? r.user : r.user + ':')]] : r.headers);
const oneLine = (s: string) => s.replace(/[\r\n\u2028\u2029]/g, ' ');
const looksJson = (s: string | null) => { if (s === null) return false; try { JSON.parse(s); return true; } catch { return false; } };

const sq = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
const js = (s: string) => JSON.stringify(s).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const py = (s: string) => {
  const e = s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t').replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
  return `'${e}'`;
};
const go = (s: string) => JSON.stringify(s.replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '\ufffd'));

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
    for (const f of r.form) pre.push(f.file ? `form.append(${js(f.name)}, fileInput.files[0]); // ${oneLine(f.value)}` : `form.append(${js(f.name)}, ${js(f.value)});`);
    pre.push('');
  }
  if (h.length) opts.push('  headers: {\n' + h.map(([k, v]) => `    ${js(k)}: ${js(v)},`).join('\n') + '\n  },');
  if (!r.follow) opts.push('  redirect: "manual",');
  if (r.form.length) opts.push('  body: form,');
  else if (r.body !== null) opts.push(`  body: ${js(r.body)},`);
  const call = opts.length ? `fetch(${js(r.url)}, {\n${opts.join('\n')}\n})` : `fetch(${js(r.url)})`;
  return `${pre.join('\n')}${pre.length ? '\n' : ''}${call}\n  .then((res) => res.text())\n  .then(console.log);`;
}

function toAxios(r: Req): string {
  const o: string[] = [`  method: ${js(r.method.toLowerCase())},`, `  url: ${js(r.url)},`];
  const pre: string[] = [];
  const h = allHeaders(r).filter(([k]) => !r.form.length || k.toLowerCase() !== 'content-type');
  if (r.form.length) {
    pre.push('const form = new FormData();');
    for (const f of r.form) pre.push(f.file ? `form.append(${js(f.name)}, fileInput.files[0]); // ${oneLine(f.value)}` : `form.append(${js(f.name)}, ${js(f.value)});`);
    pre.push('');
  }
  if (h.length) o.push('  headers: {\n' + h.map(([k, v]) => `    ${js(k)}: ${js(v)},`).join('\n') + '\n  },');
  if (r.form.length) o.push('  data: form,');
  else if (r.body !== null) o.push(`  data: ${js(r.body)},`);
  if (r.follow) o.push('  maxRedirects: 5,'); else o.push('  maxRedirects: 0,', '  validateStatus: () => true,');
  return `import axios from 'axios';\n\n${pre.join('\n')}${pre.length ? '\n' : ''}axios({\n${o.join('\n')}\n}).then((res) => console.log(res.data));`;
}

function toPython(r: Req): string {
  const a: string[] = [`${py(r.method)}`, py(r.url)];
  const h = r.headers.filter(([k]) => !r.form.length || k.toLowerCase() !== 'content-type');
  if (h.length) a.push('headers={\n' + h.map(([k, v]) => `        ${py(k)}: ${py(v)},`).join('\n') + '\n    }');
  if (r.user !== null) { const i = r.user.indexOf(':'); a.push(`auth=(${py(i < 0 ? r.user : r.user.slice(0, i))}, ${py(i < 0 ? '' : r.user.slice(i + 1))})`); }
  if (r.form.length) {
    a.push('files=[\n' + r.form.map((f) => `        (${py(f.name)}, ${f.file ? `open(${py(f.value)}, 'rb')` : `(None, ${py(f.value)})`}),`).join('\n') + '\n    ]');
  } else if (r.body !== null) a.push(`data=${py(r.body)}${/[^\u0000-\u00ff]/.test(r.body) ? ".encode('utf-8')" : ''}`);
  if (r.insecure) a.push('verify=False');
  if (!r.follow) a.push('allow_redirects=False');
  return `import requests\n\nres = requests.request(\n    ${a.join(',\n    ')},\n)\nprint(res.text)`;
}

function toHttpie(r: Req): string {
  const parts = ['http'];
  if (r.form.length) parts.push('--multipart');
  if (r.insecure) parts.push('--verify=no');
  if (r.follow) parts.push('--follow');
  if (r.user !== null) parts.push('-a ' + sq(r.user));
  parts.push(r.method, sq(r.url));
  for (const [k, v] of r.headers) if (!(r.form.length && k.toLowerCase() === 'content-type')) parts.push(sq(`${k}:${v}`));
  for (const f of r.form) parts.push(sq(`${f.name.replace(/([:=@\\])/g, '\\$1')}${f.file ? '@' : '='}${f.value}`));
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
    for (const f of r.form) lines.push(f.file ? `\t// ${go(f.name)}: attach the file ${go(oneLine(f.value))} with w.CreateFormFile` : `\tw.WriteField(${go(f.name)}, ${go(f.value)})`);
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
  if (!/^[A-Za-z]+$/.test(r.method)) throw new CurlError('The request method should be a word such as GET or POST.');
  const m = r.method.toUpperCase();
  const msg = 'fetch and axios cannot send a body with GET or HEAD.';
  if ((m === 'GET' || m === 'HEAD') && (r.body !== null || r.form.length) && !r.notes.includes(msg)) r.notes.push(msg);
}

export const SAMPLE = `curl -X POST 'https://api.example.com/users' \\
  -H 'Content-Type: application/json' \\
  -H 'Authorization: Bearer YOUR_TOKEN' \\
  -d '{"name":"Ada","admin":false}'`;
