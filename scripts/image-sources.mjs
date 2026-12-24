// The source code of the GPL, LGPL and MPL system packages in the container images (not of the web app engines), collected into a folder that becomes the image
// morph-sources:<version> (scripts/image-sources.Dockerfile; how to: docs/docker-images.md). The image workflow runs it.
//   node scripts/image-sources.mjs <output folder> <PACKAGES.txt of an image>...
// What to fetch comes from the lists inside the built images, so it is what these images hold. Every file is checked against a
// hash: Alpine's against the sha512sums of the package recipe at the commit that the package names, Ubuntu's against the
// sha256 that Launchpad gives and the list in the .dsc. Anything that cannot be fetched or checked stops the run.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Licences that ask for the source next to the program. */
const NEEDS_SOURCE = /GPL|MPL/;
const APORTS = 'https://github.com/alpinelinux/aports.git'; // Alpine's own GitLab refuses scripted downloads
const DISTFILES = 'https://distfiles.alpinelinux.org/distfiles';
const LAUNCHPAD = 'https://api.launchpad.net/1.0/ubuntu/+archive/primary';
const ATTEMPTS = 4;
const LIMIT = 300 * 1024 * 1024; // the largest download that is accepted; GCC's source is under 100 MB

const hash = (algorithm, data) => createHash(algorithm).update(data).digest('hex');
/** A name that comes from a package database, a recipe or Launchpad and becomes part of a path. */
function safe(name) {
  if (!/^[A-Za-z0-9_+~][A-Za-z0-9._+~:-]*$/.test(name)) throw new Error(`Not a usable file name: ${JSON.stringify(name)}`);
  return name;
}

/** What the lists ask for: Alpine recipes (with their branch) and Ubuntu source packages, each with the packages built from it. */
export function wanted(lists) {
  const alpine = new Map();
  const ubuntu = new Map();
  for (const text of lists) {
    const entries = [...text.matchAll(/^(\S+) (\S+)\n {4}Licence: (.*)\n((?: {4}.*(?:\n|$))*)/gm)];
    const all = [...text.matchAll(/^ {4}Licence: (.*)$/gm)].filter(([, licence]) => NEEDS_SOURCE.test(licence));
    const needed = entries.filter(([, , , licence]) => NEEDS_SOURCE.test(licence));
    if (!needed.length || needed.length !== all.length) throw new Error('A package list has no entry that needs source, or one that cannot be read');
    // Every Alpine image has alpine-release; its version names the branch whose file server has the sources.
    const release = entries.find(([, name]) => name === 'alpine-release')?.[2].match(/^(\d+\.\d+)\./)?.[1];
    for (const [, name, version, , rest] of needed) {
      const source = rest.match(/^ {4}Source: {2}(.*)$/m)?.[1] ?? '';
      const apk = source.match(/^package "([^"]+)" of Alpine Linux, recipe in https:\/\/github\.com\/alpinelinux\/aports\/tree\/([0-9a-f]{40})$/);
      const deb = source.match(/^https:\/\/launchpad\.net\/ubuntu\/\+source\/([^/]+)\/([^/\s]+)$/);
      let map, key, value;
      if (apk) {
        if (!release) throw new Error(`No alpine-release version in the list of ${name}`);
        [map, key, value] = [alpine, `${apk[1]} ${apk[2]}`, { origin: safe(apk[1]), commit: apk[2], branch: `v${release}` }];
      } else if (deb) [map, key, value] = [ubuntu, `${deb[1]} ${deb[2]}`, { source: safe(deb[1]), version: safe(deb[2]) }];
      else throw new Error(`${name} ${version} needs source, but its source address is not one this script knows: ${source}`);
      if (!map.has(key)) map.set(key, { ...value, packages: new Set() });
      map.get(key).packages.add(`${name} ${version}`);
    }
  }
  return { alpine: [...alpine.values()], ubuntu: [...ubuntu.values()] };
}

/** The files and sha512 hashes that a recipe (APKBUILD) lists. The recipe is read as text, never run. */
export function checksums(recipe) {
  // A recipe that names sources must have one list of hashes that can be read, or nothing of it would be checked or fetched.
  const hasSource = /^[ \t]*source\+?=(?!(?:""|'')?[ \t]*(?:#.*)?$|"\s*")/m.test(recipe);
  const assigned = recipe.match(/^[ \t]*sha512sums\+?=/gm)?.length ?? 0;
  const block = recipe.match(/^sha512sums="([^"]*)"/m)?.[1];
  const lines = (block ?? '').split('\n').filter((line) => line.trim());
  if (assigned > 1) throw new Error('The recipe sets sha512sums more than once');
  if (assigned && block === undefined) throw new Error('Cannot read the sha512sums of the recipe: not one sha512sums="..." block');
  if (hasSource && !lines.length) throw new Error('The recipe names sources but has no sha512sums for them');
  return lines.map((line) => {
    const match = line.trim().match(/^([0-9a-f]{128}) {2}(\S+)$/);
    if (!match) throw new Error(`Cannot read this checksum line: ${line}`);
    return { sha512: match[1], name: safe(match[2]) };
  });
}

const pause = (ms) => new Promise((done) => setTimeout(done, ms));

/** Runs `action` again after a failure, waiting longer each time. */
async function retry(action, wait) {
  for (let attempt = 1; ; attempt++) {
    try {
      return action();
    } catch (error) {
      if (attempt === ATTEMPTS) throw error;
      await pause(wait * attempt);
    }
  }
}

/** The body of a response, or null when it is larger than `limit` bytes. */
async function body(res, limit) {
  if (Number(res.headers.get('content-length')) > limit) return null;
  const chunks = [];
  let size = 0;
  for await (const chunk of res.body ?? []) {
    size += chunk.length;
    if (size > limit) return null; // leaving the loop cancels the download
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** The body of an address, or null when there is nothing there (404). Other failures are tried again; a too large file is not. */
async function download(url, { fetch: get, wait, limit }) {
  let last;
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    if (attempt) await pause(wait * attempt);
    let data;
    try {
      const res = await get(url, { signal: AbortSignal.timeout(600_000) });
      if (res.status === 404) return null;
      if (!res.ok) {
        last = `HTTP ${res.status}`;
        continue;
      }
      data = await body(res, limit);
    } catch (error) {
      last = error.message;
      continue;
    }
    if (!data) throw new Error(`${url} is larger than ${limit} bytes`);
    return data;
  }
  throw new Error(`Could not download ${url}: ${last}`);
}

/** Writes a downloaded file. It never replaces one that is there, such as the recipe archive. */
function save(path, data) {
  try {
    writeFileSync(path, data, { flag: 'wx' });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Error(`${path} exists already: a source file must not replace another file`);
  }
}

async function alpineSources(items, out, net, aports) {
  const repo = mkdtempSync(join(tmpdir(), 'morph-aports-'));
  const git = (...args) => execFileSync('git', ['-C', repo, ...args], { maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], timeout: 600_000 });
  try {
    git('init', '-q');
    git('remote', 'add', 'origin', aports);
    for (const { origin, commit, branch } of items) {
      await retry(() => git('fetch', '-q', '--depth', '1', '--filter=blob:none', 'origin', commit), net.wait);
      const path = ['main', 'community'].map((part) => `${part}/${origin}`).find((p) => git('ls-tree', commit, '--', p).length);
      if (!path) throw new Error(`No recipe for ${origin} in aports at ${commit}`);
      const dir = join(out, 'alpine', `${origin}-${commit.slice(0, 12)}`);
      mkdirSync(dir, { recursive: true });
      // The whole recipe folder: APKBUILD, patches, install scripts and the other files of the package.
      // This is where git fetches the files of the folder, so it is tried again too.
      await retry(() => git('archive', '--format=tar.gz', `--output=${join(dir, 'recipe.tar.gz')}`, commit, '--', path), net.wait);
      const local = new Set(git('ls-tree', '--name-only', commit, '--', `${path}/`).toString().split('\n').map((p) => basename(p)));
      for (const { name, sha512 } of checksums(git('cat-file', 'blob', `${commit}:${path}/APKBUILD`).toString())) {
        const inRecipe = local.has(name);
        const data = inRecipe
          ? git('cat-file', 'blob', `${commit}:${path}/${name}`)
          : await download(`${DISTFILES}/${branch}/${encodeURIComponent(name)}`, net);
        if (!data) throw new Error(`${name} of ${origin} is not on Alpine's file server (${DISTFILES}/${branch}/)`);
        if (hash('sha512', data) !== sha512) throw new Error(`${name} of ${origin} is not the file its recipe names (sha512 differs)`);
        if (!inRecipe) save(join(dir, name), data);
      }
    }
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
}

/** The files and sha256 hashes that a .dsc lists under Checksums-Sha256. */
function dscFiles(dsc) {
  const block = dsc.match(/^Checksums-Sha256:[ \t]*\r?\n((?:[ \t].*(?:\r?\n|$))+)/m)?.[1] ?? '';
  return block.split('\n').filter((line) => line.trim()).map((line) => {
    const match = line.trim().match(/^([0-9a-f]{64}) +\d+ +(\S+)$/);
    if (!match) throw new Error(`Cannot read this checksum line of a .dsc: ${line}`);
    return { sha256: match[1], name: safe(match[2]) };
  });
}

async function ubuntuSources(items, out, net) {
  const json = async (url) => {
    const body = await download(url, net);
    if (!body) throw new Error(`Launchpad has nothing at ${url}`);
    return JSON.parse(body);
  };
  for (const { source, version } of items) {
    const query = new URLSearchParams({ 'ws.op': 'getPublishedSources', source_name: source, version, exact_match: 'true' });
    const published = (await json(`${LAUNCHPAD}?${query}`)).entries?.[0];
    if (!published?.self_link?.startsWith(`${LAUNCHPAD}/`)) throw new Error(`Launchpad does not list ${source} ${version}`);
    const files = await json(`${published.self_link}?ws.op=sourceFileUrls&include_meta=true`);
    if (!files.some((f) => f.url.endsWith('.dsc'))) throw new Error(`Launchpad has no source package of ${source} ${version}`);
    const dir = join(out, 'ubuntu', `${source}_${version.replace(':', '_')}`);
    mkdirSync(dir, { recursive: true });
    const got = new Map();
    let dsc;
    for (const { url, sha256 } of files) {
      if (!url.startsWith('https://launchpad.net/')) throw new Error(`Unexpected address for ${source}: ${url}`);
      const name = safe(decodeURIComponent(url.slice(url.lastIndexOf('/') + 1)));
      const data = await download(url, net);
      if (!data || hash('sha256', data) !== sha256) throw new Error(`${name} of ${source} ${version} is missing or has another sha256`);
      save(join(dir, name), data);
      got.set(name, sha256);
      if (name.endsWith('.dsc')) dsc = data.toString();
    }
    // Launchpad's answer has to hold the whole source package: every file that the .dsc names.
    const listed = dscFiles(dsc ?? '');
    if (!listed.length) throw new Error(`The .dsc of ${source} ${version} lists no files under Checksums-Sha256`);
    for (const { name, sha256 } of listed) {
      if (got.get(name) !== sha256) throw new Error(`${name}, listed in the .dsc of ${source} ${version}, is missing or has another sha256`);
    }
  }
}

const filesIn = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name)).sort();

const README = (items) => `Source code for the Morph container images
==========================================

The source of the system packages under the GPL, LGPL or MPL in the images morph-web and morph-api of the same version.
It does not have the source of the engines of the web app, such as FFmpeg (@ffmpeg/core) and Pyodide: for those see
/usr/share/nginx/html/licences/ffmpeg-source.txt and the NOTICE.txt files next to the engines in morph-web.
Each package keeps its own licence; the texts are in its source. The folder lists/ has the package lists of the images.

alpine/<package>-<commit>/   recipe.tar.gz (APKBUILD, patches and scripts from Alpine Linux at that commit) and the source archives
ubuntu/<package>_<version>/  the Ubuntu source package (unpack with: dpkg-source -x <file>.dsc)
SHA256SUMS                   the hash of every file here

Built from this source
----------------------

${items.map(([folder, packages]) => `${folder}\n    ${[...packages].sort().join(', ')}\n`).join('')}`;

/** Fills `out` (which must be empty or missing) with the sources that the lists ask for. */
export async function collect({ lists, out, fetch: get = fetch, aports = APORTS, wait = 5000, limit = LIMIT }) {
  const { alpine, ubuntu } = wanted(lists.map((path) => readFileSync(path, 'utf8')));
  mkdirSync(join(out, 'lists'), { recursive: true });
  if (readdirSync(out).length > 1 || readdirSync(join(out, 'lists')).length) throw new Error(`${out} is not empty`);
  for (const path of lists) copyFileSync(path, join(out, 'lists', basename(path)));
  const net = { fetch: get, wait, limit };
  if (alpine.length) await alpineSources(alpine, out, net, aports);
  await ubuntuSources(ubuntu, out, net);
  writeFileSync(join(out, 'README.txt'), README([
    ...alpine.map((a) => [`alpine/${a.origin}-${a.commit.slice(0, 12)}`, a.packages]),
    ...ubuntu.map((u) => [`ubuntu/${u.source}_${u.version.replace(':', '_')}`, u.packages]),
  ]));
  const sums = filesIn(out).map((path) => `${hash('sha256', readFileSync(path))}  ${relative(out, path).split(sep).join('/')}\n`);
  writeFileSync(join(out, 'SHA256SUMS'), sums.join(''));
  return { recipes: alpine.length, packages: ubuntu.length, files: sums.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [out, ...lists] = process.argv.slice(2);
  if (!out || !lists.length) {
    console.error('Usage: node scripts/image-sources.mjs <output folder> <PACKAGES.txt>...');
    process.exit(2);
  }
  const { recipes, packages, files } = await collect({ lists, out });
  console.log(`Sources of the images: ${recipes} Alpine recipes, ${packages} Ubuntu source packages, ${files} files in ${out}.`);
}
