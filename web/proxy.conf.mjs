// What ng serve does not serve itself: /api goes to the API (proxy.conf.json), and /csharp/ is read from csharp/out/site.
// The C# engine is not among the development assets of angular.json because its worker scripts need their own
// Content-Security-Policy, which ng serve cannot send for single files. Build the engine first: npm run build:csharp.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSandboxCsp } from './scripts/csp-lib.mjs';

const web = fileURLToPath(new URL('.', import.meta.url));
const site = join(web, 'csharp', 'out', 'site');
const TYPES = { '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8' };

function serveEngine(req, res) {
  const file = normalize(join(site, decodeURIComponent(new URL(req.url, 'http://x').pathname).slice('/csharp/'.length)));
  if (!file.startsWith(site + sep) || !existsSync(file) || !statSync(file).isFile()) {
    if (!existsSync(site)) console.error('The C# engine is not built. Run: npm run build:csharp');
    res.statusCode = 404;
    res.end();
    return req.url;
  }
  res.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp'); // the pages are isolated, so their workers must be too (angular.json has it for the rest)
  if (file.endsWith('.worker.js')) res.setHeader('Content-Security-Policy', buildSandboxCsp());
  res.end(readFileSync(file));
  return req.url;
}

export default {
  ...JSON.parse(readFileSync(join(web, 'proxy.conf.json'), 'utf8')),
  // `bypass` answers itself, so the target is never asked.
  '/csharp/': { target: 'http://127.0.0.1:9', bypass: serveEngine },
};
