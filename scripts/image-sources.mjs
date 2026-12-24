// The source code of the GPL, LGPL and MPL packages in the container images, collected into a folder that becomes the image
// morph-sources:<version> (scripts/image-sources.Dockerfile; how to: docs/docker-images.md). The image workflow runs it.
//   node scripts/image-sources.mjs <output folder> <PACKAGES.txt of an image>...
// What to fetch comes from the lists inside the built images, so it is what these images hold. Every file is checked against a
// hash: Alpine's against the sha512sums of the package recipe at the commit that the package names, Ubuntu's against the
// sha256 that Launchpad gives. Anything that cannot be fetched or checked stops the run.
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
  const block = recipe.match(/^sha512sums="([^"]*)"/m)?.[1];
  const lines = (block ?? '').split('\n').filter((line) => line.trim());
  return lines.map((line) => {
    const match = line.trim().match(/^([0-9a-f]{128}) {2}(\S+)$/);
    if (!match) throw new Error(`Cannot read this checksum line: ${line}`);
    return { sha512: match[1], name: safe(match[2]) };
  });
}

/** The body of an address, or null when there is nothing there (404). Other failures are tried again. */
async function download(url, { fetch: get, wait }) {
  let last;
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt) await new Promise((done) => setTimeout(done, wait * attempt));
    try {
      const res = await get(url, { signal: AbortSignal.timeout(600_000) });
      if (res.status === 404) return null;
      if (res.ok) return Buffer.from(await res.arrayBuffer());
      last = `HTTP ${res.status}`;
    } catch (error) {
      last = error.message;
    }
  }
  throw new Error(`Could not download ${url}: ${last}`);
}

async function alpineSources(items, out, net, aports) {
  const repo = mkdtempSync(join(tmpdir(), 'morph-aports-'));
  const git = (...args) => execFileSync('git', ['-C', repo, ...args], { maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    git('init', '-q');
    git('remote', 'add', 'origin', aports);
    for (const { origin, commit, branch } of items) {
      git('fetch', '-q', '--depth', '1', '--filter=blob:none', 'origin', commit);
      const path = ['main', 'community'].map((part) => `${part}/${origin}`).find((p) => git('ls-tree', commit, '--', p).length);
      if (!path) throw new Error(`No recipe for ${origin} in aports at ${commit}`);
      const dir = join(out, 'alpine', `${origin}-${commit.slice(0, 12)}`);
      mkdirSync(dir, { recursive: true });
      // The whole recipe folder: APKBUILD, patches, install scripts and the other files of the package.
      git('archive', '--format=tar.gz', `--output=${join(dir, 'recipe.tar.gz')}`, commit, '--', path);
      const local = new Set(git('ls-tree', '--name-only', commit, '--', `${path}/`).toString().split('\n').map((p) => basename(p)));
      for (const { name, sha512 } of checksums(git('cat-file', 'blob', `${commit}:${path}/APKBUILD`).toString())) {
        const inRecipe = local.has(name);
        const data = inRecipe
          ? git('cat-file', 'blob', `${commit}:${path}/${name}`)
          : await download(`${DISTFILES}/${branch}/${encodeURIComponent(name)}`, net);
        if (!data) throw new Error(`${name} of ${origin} is not on Alpine's file server (${DISTFILES}/${branch}/)`);
        if (hash('sha512', data) !== sha512) throw new Error(`${name} of ${origin} is not the file its recipe names (sha512 differs)`);
        if (!inRecipe) writeFileSync(join(dir, name), data);
      }
    }
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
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
    for (const { url, sha256 } of files) {
      if (!url.startsWith('https://launchpad.net/')) throw new Error(`Unexpected address for ${source}: ${url}`);
      const name = safe(decodeURIComponent(url.slice(url.lastIndexOf('/') + 1)));
      const data = await download(url, net);
      if (!data || hash('sha256', data) !== sha256) throw new Error(`${name} of ${source} ${version} is missing or has another sha256`);
      writeFileSync(join(dir, name), data);
    }
  }
}

const filesIn = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name)).sort();

const README = (items) => `Source code for the Morph container images
==========================================

The source of the packages under the GPL, LGPL or MPL in the images morph-web and morph-api of the same version.
Each package keeps its own licence; the texts are in its source. The folder lists/ has the package lists of the images.

alpine/<package>-<commit>/   recipe.tar.gz (APKBUILD, patches and scripts from Alpine Linux at that commit) and the source archives
ubuntu/<package>_<version>/  the Ubuntu source package (unpack with: dpkg-source -x <file>.dsc)
SHA256SUMS                   the hash of every file here

Built from this source
----------------------

${items.map(([folder, packages]) => `${folder}\n    ${[...packages].sort().join(', ')}\n`).join('')}`;

/** Fills `out` (which must be empty or missing) with the sources that the lists ask for. */
export async function collect({ lists, out, fetch: get = fetch, aports = APORTS, wait = 5000 }) {
  const { alpine, ubuntu } = wanted(lists.map((path) => readFileSync(path, 'utf8')));
  mkdirSync(join(out, 'lists'), { recursive: true });
  if (readdirSync(out).length > 1 || readdirSync(join(out, 'lists')).length) throw new Error(`${out} is not empty`);
  for (const path of lists) copyFileSync(path, join(out, 'lists', basename(path)));
  const net = { fetch: get, wait };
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
