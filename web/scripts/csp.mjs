// Runs after scripts/seo.mjs. Reads every built HTML page, hashes its inline scripts and writes the security headers
// for the host: dist/web/security-headers.conf (nginx include), dist/web/sandbox-headers.conf (the same
// for the worker scripts of the C# sandbox, with their stricter policy) and dist/web/browser/_headers (Netlify/Cloudflare).
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCsp, buildSandboxCsp, headersFile, inlineHandlers, inlineScriptHashes, nginxSnippet } from './csp-lib.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const browser = join(root, 'dist', 'web', 'browser');

function* htmlFiles(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* htmlFiles(p);
    else if (name.endsWith('.html')) yield p;
  }
}

const hashes = new Set();
let pages = 0;
for (const file of htmlFiles(browser)) {
  const html = readFileSync(file, 'utf8');
  const handlers = inlineHandlers(html);
  if (handlers.length) throw new Error(`${file} has inline event handlers (${handlers.join(', ')}); a strict CSP would block them.`);
  for (const h of inlineScriptHashes(html)) hashes.add(h);
  pages++;
}
if (pages === 0) throw new Error(`No HTML pages found in ${browser}`);
const allowed = [...hashes].sort();
const csp = buildCsp(allowed);
// Final check on the finished pages: every inline script must be covered by the policy that is about to be written.
for (const file of htmlFiles(browser)) {
  const missing = inlineScriptHashes(readFileSync(file, 'utf8')).filter((h) => !allowed.includes(h));
  if (missing.length) throw new Error(`${file} has an inline script the policy does not allow: ${missing.join(' ')}`);
}
writeFileSync(join(root, 'dist', 'web', 'security-headers.conf'), nginxSnippet(csp));
writeFileSync(join(root, 'dist', 'web', 'sandbox-headers.conf'), nginxSnippet(buildSandboxCsp()));
const { version } = JSON.parse(readFileSync(join(browser, 'csharp', 'engine.json'), 'utf8'));
writeFileSync(join(browser, '_headers'), headersFile(csp, ['compile', 'run'].map((n) => `/csharp/${version}/${n}.worker.js`)));
console.log(`CSP: ${hashes.size} inline script hash(es) from ${pages} pages; wrote security-headers.conf, sandbox-headers.conf and _headers.`);
