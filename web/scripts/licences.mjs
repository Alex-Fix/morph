// The licence notices Morph serves (design: docs/design/2026-12-23-third-party-licences.md, how to: src/licences/README.md).
//   node scripts/licences.mjs           writes the notices into src/licences/site and deploy/notices (both are committed)
//   node scripts/licences.mjs --fetch   first downloads the licence texts of src/licences/texts again and records their hashes
//   node scripts/licences.mjs --check   fails when a notice is missing or out of date (part of npm run check:assets)
//   node scripts/licences.mjs --dist    after ng build: writes the list of bundled libraries and checks everything the build serves
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { INLINED, MISSING_TEXTS, NESTED, PACKAGE_NOTICES, TEXTS, notices } from './licences-data.mjs';
import { bundledList, bundledNames, checkComponents, folderProblems, isLiberation1, noticeProblems, noticeText, sourceText } from './licences-lib.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(root, '..');
const texts = join(root, 'src/licences/texts');
const site = join(root, 'src/licences/site');
const dist = join(root, 'dist/web/browser');
const mode = process.argv[2] ?? '--write';
const read = (p) => readFileSync(p, 'utf8');
const json = (p) => JSON.parse(read(join(root, p)));
const sha = (data) => createHash('sha256').update(data).digest('hex');
const fail = (problems, what) => {
  if (!problems.length) return;
  console.error(`${what} failed:\n - ${problems.join('\n - ')}`);
  process.exit(1);
};

const { components } = json('src/licences/components.json');
const ffmpeg = json('src/licences/ffmpeg-source.json');
const fontsVersion = /FONTS_VERSION = '([^']+)'/.exec(read(join(root, 'src/app/shared/pdf/pdf-fonts.ts')))[1];
const version = (pkg) => (pkg === 'liberation' ? fontsVersion : json(`node_modules/${pkg}/package.json`).version);

/** The licence file of an installed package. */
function packageLicence(pkg) {
  const dir = join(root, 'node_modules', pkg);
  const file = readdirSync(dir).filter((f) => /^(licen[cs]e|copying)/i.test(f)).sort()[0];
  if (!file) throw new Error(`${pkg} has no licence file; add its text to MISSING_TEXTS in scripts/licences-data.mjs`);
  return read(join(dir, file));
}
/** A text of a notice: a file of src/licences/texts, of an installed package or of this folder. */
function load(file) {
  if (file.startsWith('package:')) return { title: file.slice(8), text: packageLicence(file.slice(8)) };
  if (file.includes('/')) return { title: file.replace(/^node_modules\//, ''), text: read(join(root, file)) };
  return { title: file, text: read(join(texts, file)) };
}

/** First line of the files that only the production build can fill. */
const PLACEHOLDER = 'This is a development copy of Morph.';

/** Path from the repository root -> content, for every generated file. */
function generated() {
  const files = new Map();
  for (const n of notices(version, ffmpeg)) for (const out of n.out) files.set(out.startsWith('repo:') ? out.slice(5) : relative(repo, join(site, out)), noticeText(n, load));
  files.set(relative(repo, join(site, 'licences/ffmpeg-source.txt')), sourceText(ffmpeg));
  for (const [name, what] of [['third-party', 'The licence texts of the libraries inside Morph'], ['csharp', 'The licence texts of the C# engine']])
    files.set(relative(repo, join(site, `licences/${name}.txt`)), `${PLACEHOLDER}\n${what} are collected by "npm run build", which replaces this file.\n`);
  return files;
}

if (mode === '--fetch') {
  const hashes = {};
  for (const [name, url] of Object.entries(TEXTS)) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${res.status} for ${url}`);
    const data = Buffer.from(await res.arrayBuffer());
    writeFileSync(join(texts, name), data);
    hashes[name] = { url, sha256: sha(data) };
  }
  writeFileSync(join(texts, 'sources.json'), JSON.stringify(hashes, null, 2) + '\n');
  console.log(`Licences: downloaded ${Object.keys(TEXTS).length} texts.`);
}

if (mode === '--fetch' || mode === '--write') {
  const files = generated();
  for (const [path, text] of files) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), text);
  }
  console.log(`Licences: wrote ${files.size} files.`);
}

if (mode === '--check') {
  const problems = [];
  const hashes = json('src/licences/texts/sources.json');
  for (const [name, url] of Object.entries(TEXTS)) {
    if (hashes[name]?.url !== url) problems.push(`src/licences/texts/${name}: not downloaded from the address in licences-data.mjs; run "node scripts/licences.mjs --fetch"`);
    else if (!existsSync(join(texts, name)) || sha(readFileSync(join(texts, name))) !== hashes[name].sha256) problems.push(`src/licences/texts/${name}: not the file that was downloaded`);
  }
  if (version('@ffmpeg/core') !== ffmpeg.version) problems.push(`src/licences/ffmpeg-source.json is for @ffmpeg/core ${ffmpeg.version}, but ${version('@ffmpeg/core')} is installed: the new version needs its own source list and archive (see src/licences/README.md)`);
  problems.push(...checkComponents(components, version));
  const models = ['models', 'ocr-data'].flatMap((f) => read(join(repo, `deploy/${f}.sha256`)).split('\n').filter((l) => /^[0-9a-f]{64} /.test(l)).map((l) => l.split(/\s+/)[1]));
  for (const folder of new Set(models.filter((m) => m.includes('/')).map((m) => m.split('/')[0]))) if (!existsSync(join(repo, `deploy/notices/${folder}.txt`))) problems.push(`deploy/notices/${folder}.txt is missing: the model needs a notice`);
  const files = generated();
  for (const [path, text] of files) if (!existsSync(join(repo, path)) || read(join(repo, path)) !== text) problems.push(`${path}: out of date; run "npm run licences"`);
  // An old version's folder would still be copied into the build.
  for (const f of walk(site)) if (!files.has(relative(repo, f))) problems.push(`${relative(repo, f)}: no longer made by the script; delete it`);
  fail(problems, 'Licence check');
  console.log(`Licence notices are up to date (${files.size} files).`);
}

if (mode === '--dist') {
  const angular = join(root, 'dist/web/3rdpartylicenses.txt');
  if (!existsSync(angular)) throw new Error('No dist/web/3rdpartylicenses.txt: build with the production configuration first.');
  const extra = Object.fromEntries(Object.entries(MISSING_TEXTS).map(([name, m]) => [name, { ...m, text: read(join(texts, m.text)), url: TEXTS[m.text] }]));
  const nested = NESTED.map((n) => ({ ...n, licence: json(`node_modules/${n.name}/package.json`).license, text: packageLicence(n.name) }));
  const problems = [];
  const names = bundledNames(read(angular));
  for (const [inside, { version: known, packages }] of Object.entries(INLINED)) {
    if (!names.includes(inside)) problems.push(`${inside} is in INLINED but is not bundled any more; remove it`);
    else if (version(inside) !== known) problems.push(`${inside} is ${version(inside)}, but INLINED in scripts/licences-data.mjs lists the packages inside ${known}; read the new file and update it (see src/licences/README.md)`);
    nested.push(...packages.map((p) => ({ ...p, inside, text: read(join(texts, p.text)), url: TEXTS[p.text] })));
  }
  for (const name of [...names, ...NESTED.map((n) => n.name)]) {
    const dir = join(root, 'node_modules', name);
    problems.push(...noticeProblems(name, existsSync(dir) ? [...walk(dir, 'node_modules')].map((f) => relative(dir, f).split('\\').join('/')) : null, PACKAGE_NOTICES[name] ?? []));
  }
  fail(problems, 'Licence check of the bundled libraries');
  const packageNotices = Object.fromEntries(Object.entries(PACKAGE_NOTICES).map(([name, list]) => [name, list.map((n) => ({ ...n, text: read(join(root, 'node_modules', name, n.file)) }))]));
  writeFileSync(join(dist, 'licences/third-party.txt'), bundledList(read(angular), extra, nested, packageNotices));
  const engine = JSON.parse(read(join(dist, 'csharp/engine.json')));
  writeFileSync(join(dist, 'licences/csharp.txt'), read(join(dist, `csharp/${engine.version}/NOTICE.txt`)));

  const files = [...walk(dist)].map((f) => relative(dist, f).split('\\').join('/'));
  problems.push(...folderProblems(files, components));
  for (const f of files.filter((x) => /Liberation[^/]*\.ttf$/.test(x))) if (isLiberation1(readFileSync(join(dist, f)))) problems.push(`${f}: Liberation 1.x is under the GPL; serve version 2`);
  for (const f of files.filter((x) => x.startsWith('licences/') && x.endsWith('.txt'))) if (read(join(dist, f)).startsWith(PLACEHOLDER)) problems.push(`${f}: still the development text`);
  fail(problems, 'Licence check of the build');
  console.log(`Licences: every engine, model runtime and font folder has a notice; ${read(join(dist, 'licences/third-party.txt')).match(/^Package: /gm).length} bundled libraries listed.`);
}

function* walk(dir, skip) {
  for (const name of readdirSync(dir)) {
    if (name === skip) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p, skip);
    else yield p;
  }
}
