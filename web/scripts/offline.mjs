// Offline support checks.
//   node scripts/offline.mjs           writes dist/offline.json: the heavy files that are not cached on first load, with sizes
//   node scripts/offline.mjs --verify  reads dist/ngsw.json and fails when a page could not open offline
// The heavy files are everything the service worker caches lazily (the ffmpeg core). Everything else is prefetched on install.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist', 'web', 'browser');
const verify = process.argv.includes('--verify');

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else yield p;
  }
}
const url = (file) => '/' + relative(dist, file).split('\\').join('/');

if (!verify) {
  const dir = join(dist, 'ffmpeg');
  const files = existsSync(dir) ? [...walk(dir)].map((f) => ({ url: url(f), size: statSync(f).size })).sort((a, b) => a.url.localeCompare(b.url)) : [];
  if (files.length === 0) throw new Error('No files under dist/ffmpeg: the video and audio tools would not work offline.');
  const bytes = files.reduce((n, f) => n + f.size, 0);
  writeFileSync(join(dist, 'offline.json'), JSON.stringify({ files, bytes }));
  console.log(`Offline: ${files.length} heavy files, ${(bytes / 1048576).toFixed(1)} MB listed in offline.json`);
} else {
  const ngsw = JSON.parse(readFileSync(join(dist, 'ngsw.json'), 'utf8'));
  const group = (name) => ngsw.assetGroups.find((g) => g.name === name);
  const app = group('app');
  const lazy = group('ffmpeg-core');
  const jq = group('jq-wasm');
  const problems = [];
  if (!app || app.installMode !== 'prefetch') problems.push('the "app" asset group must prefetch');
  if (!lazy || lazy.installMode !== 'lazy') problems.push('the "ffmpeg-core" asset group must exist and be lazy');
  const prefetched = new Set(app?.urls ?? []);
  if (!jq || jq.installMode !== 'lazy') problems.push('the "jq-wasm" asset group must exist and be lazy');
  const lazyUrls = new Set(lazy?.urls ?? []);
  const jqUrls = new Set(jq?.urls ?? []);
  // Every script, style, wasm and the page shell must be installed up front, or a tool page would fail offline.
  for (const f of walk(dist)) {
    const u = url(f);
    if (/^\/jq\//.test(u)) { if (!jqUrls.has(u)) problems.push(`${u} is not in the lazy jq group`); continue; }
    if (/^\/ffmpeg\//.test(u)) { if (!lazyUrls.has(u)) problems.push(`${u} is not in the lazy ffmpeg group`); continue; }
    if (/\.(js|css|wasm)$/.test(u) && !prefetched.has(u)) problems.push(`${u} is not prefetched`);
  }
  for (const u of ['/index.html', '/manifest.webmanifest', '/offline.json']) if (!prefetched.has(u)) problems.push(`${u} is not prefetched`);
  if (ngsw.index !== '/index.html') problems.push('the navigation fallback must be /index.html');
  const listed = JSON.parse(readFileSync(join(dist, 'offline.json'), 'utf8')).files.map((f) => f.url);
  for (const u of listed) if (!lazyUrls.has(u)) problems.push(`${u} is listed in offline.json but not cached by the service worker`);
  if (problems.length) {
    console.error('Offline check failed:\n - ' + problems.join('\n - '));
    process.exit(1);
  }
  console.log(`Offline check passed: ${prefetched.size} files prefetched, ${lazyUrls.size + jqUrls.size} cached on request.`);
}
