// The gate's server: production headers (web/scripts/csp-lib.mjs), the sandbox policy on the worker scripts, and a log of
// every request and connection. No report-uri: a violation report would itself be a request.
import http from 'node:http';
import dgram from 'node:dgram';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCsp, buildSandboxCsp, OTHER_HEADERS } from '../../scripts/csp-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(here, '../out/dist');
const web = path.resolve(here, '../..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm' };

/** @returns {Promise<{log: string[], close(): void}>} `port` serves the site; `port + 1` is another origin (http and udp) that must stay silent. */
export async function startServer(port, swFiles = {}) {
  const log = [];
  const site = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    log.push(`${req.method} ${req.url}`);
    for (const [k, v] of OTHER_HEADERS) res.setHeader(k, v);
    // /csharp/ is served as planned for production; /nopolicy/ is the same files without the stricter policy,
    // /joined/ with both in one header (what a _headers host sends), /nocsp/ without any, which only proves that requests to the other origin are logged.
    const m = /^\/(csharp|joined|nopolicy|nocsp)\/(.+)$/.exec(url.pathname);
    const strict = m?.[1] === 'csharp' && m[2].endsWith('.worker.js');
    if (m?.[1] !== 'nocsp') res.setHeader('Content-Security-Policy', strict ? buildSandboxCsp() : m?.[1] === 'joined' ? `${buildCsp([])}, ${buildSandboxCsp()}` : buildCsp([]));
    let body;
    if (swFiles[url.pathname]) body = swFiles[url.pathname]();
    else {
      const file = m ? path.join(dist, m[2]) : { '/': path.join(here, 'index.html'), '/page.mjs': path.join(here, 'page.mjs'), '/ngsw-worker.js': path.join(web, 'node_modules/@angular/service-worker/ngsw-worker.js') }[url.pathname];
      if (!file || !(file + path.sep).startsWith(web) || !fs.existsSync(file)) return res.writeHead(404).end();
      body = fs.readFileSync(file);
    }
    res.setHeader('content-type', url.pathname === '/' ? TYPES['.html'] : TYPES[path.extname(url.pathname)] ?? 'application/octet-stream');
    res.setHeader('cache-control', m ? 'public, max-age=31536000, immutable' : 'no-cache');
    res.end(body);
  });
  site.on('upgrade', (req, socket) => { log.push(`UPGRADE ${req.url}`); socket.destroy(); });
  const other = http.createServer((req, res) => { log.push(`OTHER ORIGIN ${req.method} ${req.url}`); res.end(); });
  other.on('connection', () => log.push('OTHER ORIGIN connection'));
  const udp = dgram.createSocket('udp4').on('message', () => log.push('OTHER ORIGIN udp'));
  await new Promise((r) => site.listen(port, '127.0.0.1', r));
  await new Promise((r) => other.listen(port + 1, '127.0.0.1', r));
  await new Promise((r) => udp.bind(port + 1, '127.0.0.1', r));
  return { log, close: () => { for (const s of [site, other]) { s.close(); s.closeAllConnections(); } udp.close(); } };
}
