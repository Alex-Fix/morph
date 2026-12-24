// Tests of the collecting of the source code for the container images: node --test scripts/image-sources.test.mjs
// The recipes come from a small git repository made here, the downloads from a table, so nothing is fetched.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checksums, collect, wanted } from './image-sources.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const temp = mkdtempSync(join(tmpdir(), 'morph-sources-'));
after(() => rmSync(temp, { recursive: true, force: true }));
let number = 0;
const folder = () => join(temp, String(++number));
const write = (path, text) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); return path; };
const sha = (algorithm, data) => createHash(algorithm).update(data).digest('hex');
const commit = 'a'.repeat(40);

const entry = (name, version, licence, source) => `${name} ${version}\n    Licence: ${licence}\n    Texts:   x\n    Source:  ${source}\n\n`;
const apk = (origin, at = commit) => `package "${origin}" of Alpine Linux, recipe in https://github.com/alpinelinux/aports/tree/${at}`;
const launchpad = (source, version) => `https://launchpad.net/ubuntu/+source/${source}/${version}`;

describe('what the lists ask for', () => {
  const web = `Installed\n---------\n\n${entry('alpine-release', '3.23.8-r0', 'MIT', apk('alpine-base'))}${entry('busybox', '1.37.0-r34', 'GPL-2.0-only', apk('busybox'))}${entry('ssl_client', '1.37.0-r34', 'GPL-2.0-only', apk('busybox'))}${entry('ca-certificates-bundle', '1-r0', 'MPL-2.0 AND MIT', apk('ca-certificates'))}${entry('zlib', '1.3-r0', 'Zlib', apk('zlib'))}`;
  const api = `${entry('libc6', '2.43-2', 'LGPL-2.1+, and others', launchpad('glibc', '2.43-2'))}${entry('zlib1g', '1:1.3', 'Zlib', launchpad('zlib', '1:1.3'))}dapper 2.1\n    Licence: Apache-2.0\n    Source:  https://github.com/DapperLib/Dapper\n`;

  it('takes GPL, LGPL and MPL packages only, each source once', () => {
    const { alpine, ubuntu } = wanted([web, api]);
    assert.deepEqual(alpine.map((a) => [a.origin, a.branch, [...a.packages]]), [
      ['busybox', 'v3.23', ['busybox 1.37.0-r34', 'ssl_client 1.37.0-r34']],
      ['ca-certificates', 'v3.23', ['ca-certificates-bundle 1-r0']],
    ]);
    assert.deepEqual(ubuntu.map((u) => [u.source, u.version]), [['glibc', '2.43-2']]);
  });

  const stops = (what, list, expected) => it(`stops for ${what}`, () => assert.throws(() => wanted([list]), expected));
  stops('an empty list', '', /no entry that needs source/);
  stops('an entry it cannot read', `${api}a package with spaces 1\n    Licence: GPL-2.0-only\n`, /cannot be read/);
  stops('a source address it does not know', entry('nginx', '1-r1', 'GPL-2.0-only', 'https://example.test/nginx.tar.gz'), /nginx 1-r1 needs source/);
  stops('an Alpine list without alpine-release', entry('busybox', '1-r0', 'GPL-2.0-only', apk('busybox')), /No alpine-release/);
  stops('a path as a name', entry('x', '1', 'GPL-2', launchpad('..', '1')), /Not a usable file name/);

  it('reads the list that the web image script writes', () => {
    const dir = folder();
    for (const name of ['gpl-2.0.txt', 'mit.txt']) write(join(dir, 'tables/texts', name), 'x\n');
    write(join(dir, 'tables/packages.txt'), 'alpine-release | MIT | mit.txt\nbusybox | GPL-2.0-only | gpl-2.0.txt\n');
    const db = write(join(dir, 'installed'), ['alpine-release 3.23.8-r0 MIT', 'busybox 1.37.0-r34 GPL-2.0-only'].map((p) => p.split(' '))
      .map(([n, v, l]) => `P:${n}\nV:${v}\nL:${l}\no:${n}\nc:${commit}\n\n`).join(''));
    assert.equal(spawnSync('sh', [join(root, 'web/docker/packages.sh'), db, db, join(dir, 'tables'), join(dir, 'out')]).status, 0);
    const { alpine } = wanted([readFileSync(join(dir, 'out/PACKAGES.txt'), 'utf8')]);
    assert.deepEqual(alpine.map((a) => [a.origin, a.commit, a.branch]), [['busybox', commit, 'v3.23']]);
  });
});

describe('the checksums of a recipe', () => {
  it('reads the files and their hashes without running the recipe', () => {
    const hash = 'b'.repeat(128);
    assert.deepEqual(checksums(`source="$pkgname.tar.gz"\nsha512sums="\n${hash}  a-1.tar.gz\n${hash}  fix.patch\n"\n`), [{ sha512: hash, name: 'a-1.tar.gz' }, { sha512: hash, name: 'fix.patch' }]);
    assert.throws(() => checksums(`sha512sums="\n${hash}  ../x\n"\n`), /Not a usable file name/);
    assert.throws(() => checksums('sha512sums="\n$(id)  x\n"\n'), /Cannot read/);
  });

  const line = `${'b'.repeat(128)}  a.tar.gz`;
  const block = `sha512sums="\n${line}\n"\n`;
  it('accepts a recipe without sources and without hashes', () => {
    for (const recipe of ['pkgname=x\n', 'source=""\n', "source=''\n", 'source=\n', 'source="\n\t"\nsha512sums=""\n']) assert.deepEqual(checksums(recipe), [], recipe);
  });
  const stops = (what, recipe, expected) => it(`stops for ${what}`, () => assert.throws(() => checksums(recipe), expected));
  stops('sources without sha512sums', 'source="a.tar.gz"\n', /no sha512sums/);
  stops('sources on several lines without sha512sums', 'source="\n\ta.tar.gz\n\t"\n', /no sha512sums/);
  stops('an unquoted source without sha512sums', 'source=$pkgname.tar.gz\n', /no sha512sums/);
  stops('sources with an empty block', 'source="a.tar.gz"\nsha512sums="\n"\n', /no sha512sums/);
  stops('a single-quoted block', `source="a.tar.gz"\nsha512sums='\n${line}\n'\n`, /not one sha512sums/);
  stops('a block without its end', `source="a.tar.gz"\nsha512sums="\n${line}\n`, /not one sha512sums/);
  stops('two blocks', `source="a.tar.gz"\n${block}${block}`, /more than once/);
});

describe('collecting', () => {
  /** An aports repository with one package, and the answers of the two file servers. `change` edits them before the run. */
  const setup = (change = () => {}, { sources = {}, options = {}, dsc } = {}) => {
    const repo = folder();
    mkdirSync(repo, { recursive: true });
    const git = (...args) => execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { encoding: 'utf8' });
    git('init', '-q');
    git('config', 'uploadpack.allowAnySHA1InWant', 'true');
    git('config', 'uploadpack.allowFilter', 'true');
    const recipe = { patch: 'patch\n', archive: 'archive\n' };
    write(join(repo, 'main/busybox/fix.patch'), recipe.patch);
    symlinkSync('fix.patch', join(repo, 'main/busybox/busybox.post-upgrade'));
    const more = Object.entries(sources).map(([name, text]) => `${sha('sha512', text)}  ${name}\n`).join('');
    write(join(repo, 'main/busybox/APKBUILD'), `source="busybox-1.tar.bz2 fix.patch"\nsha512sums="\n${sha('sha512', recipe.patch)}  fix.patch\n${sha('sha512', recipe.archive)}  busybox-1.tar.bz2\n${more}"\n`);
    git('add', '-A');
    git('commit', '-qm', 'recipe');
    const at = git('rev-parse', 'HEAD').trim();
    const api = 'https://api.launchpad.net/1.0/ubuntu/+archive/primary';
    const pub = `${api}/+sourcepub/1`;
    const files = 'https://launchpad.net/ubuntu/+archive/primary/+sourcefiles/glibc/1:2';
    const orig = 'glibc_2.orig.tar.xz';
    const description = dsc ?? `Format: 3.0 (quilt)\nChecksums-Sha256:\n ${sha('sha256', orig)} ${orig.length} ${orig}\nFiles:\n x 1 ${orig}\n`;
    const contents = { 'glibc_2.dsc': description, [orig]: orig };
    const answers = {
      'https://distfiles.alpinelinux.org/distfiles/v3.23/busybox-1.tar.bz2': recipe.archive,
      [`${api}?ws.op=getPublishedSources&source_name=glibc&version=1%3A2&exact_match=true`]: JSON.stringify({ entries: [{ self_link: pub }] }),
      [`${pub}?ws.op=sourceFileUrls&include_meta=true`]: JSON.stringify(Object.entries(contents).map(([n, text]) => ({ url: `${files}/${n}`, sha256: sha('sha256', text) }))),
      ...Object.fromEntries(Object.entries(contents).map(([n, text]) => [`${files}/${n}`, text])),
      ...Object.fromEntries(Object.entries(sources).map(([n, text]) => [`https://distfiles.alpinelinux.org/distfiles/v3.23/${n}`, text])),
    };
    change(answers);
    const list = write(join(folder(), 'web.txt'), entry('alpine-release', '3.23.8-r0', 'MIT', apk('alpine-base', at)) + entry('busybox', '1-r0', 'GPL-2.0-only', apk('busybox', at)) + entry('libc6', '1:2', 'LGPL-2.1+', launchpad('glibc', '1:2')));
    const get = async (url) => (url in answers ? new Response(answers[url]) : new Response('', { status: 404 }));
    const out = folder();
    return { out, at, run: () => collect({ lists: [list], out, fetch: get, aports: repo, wait: 0, ...options }) };
  };

  it('writes the recipe, the archives, the lists, a README and the hashes', async () => {
    const { out, at, run } = setup();
    assert.deepEqual(await run(), { recipes: 1, packages: 1, files: 6 });
    const dir = join(out, 'alpine', `busybox-${at.slice(0, 12)}`);
    const names = execFileSync('tar', ['-tzf', join(dir, 'recipe.tar.gz')], { encoding: 'utf8' });
    for (const name of ['APKBUILD', 'fix.patch', 'busybox.post-upgrade']) assert.ok(names.includes(`main/busybox/${name}\n`), name);
    assert.equal(readFileSync(join(dir, 'busybox-1.tar.bz2'), 'utf8'), 'archive\n');
    assert.ok(!existsSync(join(dir, 'fix.patch'))); // it is in the recipe archive
    assert.match(readFileSync(join(out, 'ubuntu/glibc_1_2/glibc_2.dsc'), 'utf8'), /^Format: 3\.0/);
    assert.match(readFileSync(join(out, 'README.txt'), 'utf8'), /ubuntu\/glibc_1_2\n {4}libc6 1:2\n/);
    const sums = readFileSync(join(out, 'SHA256SUMS'), 'utf8').trim().split('\n');
    assert.equal(sums.length, 6);
    for (const line of sums) {
      const [hash, name] = line.split('  ');
      assert.equal(sha('sha256', readFileSync(join(out, name))), hash, name);
    }
    await assert.rejects(run(), /is not empty/);
  });

  const archive = 'https://distfiles.alpinelinux.org/distfiles/v3.23/busybox-1.tar.bz2';
  const each = (answers, part, change) => Object.keys(answers).filter((key) => key.includes(part)).forEach(change);
  const stops = (what, change, expected) => it(`stops for ${what}`, async () => assert.rejects(setup(change).run(), expected));
  stops('a source archive that is gone', (a) => delete a[archive], /not on Alpine's file server/);
  stops('a source archive that is not the one of the recipe', (a) => (a[archive] = 'other'), /sha512 differs/);
  stops('a package that Launchpad does not list', (a) => each(a, 'getPublished', (key) => (a[key] = '{"entries":[]}')), /does not list glibc 1:2/);
  stops('an Ubuntu file with another hash', (a) => each(a, '.orig.tar.xz', (key) => (a[key] = 'other')), /another sha256/);
  stops('an address of Launchpad that answers nothing', (a) => each(a, 'getPublished', (key) => delete a[key]), /Launchpad has nothing/);
  // What Launchpad lists is cut down to the .dsc, so the other file of the source package is missing.
  stops('a file of the .dsc that Launchpad does not list', (a) => each(a, 'sourceFileUrls', (key) => (a[key] = JSON.stringify(JSON.parse(a[key]).slice(0, 1)))), /orig\.tar\.xz, listed in the \.dsc of glibc 1:2, is missing/);

  const rejects = (what, extra, expected) => it(`stops for ${what}`, async () => assert.rejects(setup(undefined, extra).run(), expected));
  rejects('a .dsc with another hash for a file', { dsc: `Checksums-Sha256:\n ${'0'.repeat(64)} 1 glibc_2.orig.tar.xz\n` }, /listed in the \.dsc of glibc 1:2, is missing or has another sha256/);
  rejects('a .dsc without Checksums-Sha256', { dsc: 'Format: 3.0 (quilt)\n' }, /lists no files/);
  rejects('a source file that would replace the recipe archive', { sources: { 'recipe.tar.gz': 'other\n' } }, /exists already/);
  rejects('a download above the size limit', { options: { limit: 4 } }, /is larger than 4 bytes/);

  it('stops for a download whose announced size is above the limit, without trying again', async () => {
    let calls = 0;
    const big = async () => (calls++, new Response('x', { headers: { 'content-length': String(301 * 1024 * 1024) } }));
    await assert.rejects(setup(undefined, { options: { fetch: big } }).run(), /is larger than 314572800 bytes/);
    assert.equal(calls, 1);
  });

  /** Runs `action` with a git in front of the real one whose first `failures` fetches fail. */
  const flaky = async (failures, action) => {
    const bin = folder();
    const real = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
    const count = write(join(bin, 'count'), '');
    write(join(bin, 'git'), `#!/bin/sh\nif [ "$3" = fetch ]; then echo x >> '${count}'; [ "$(wc -l < '${count}')" -gt ${failures} ] || exit 1; fi\nexec '${real}' "$@"\n`);
    chmodSync(join(bin, 'git'), 0o755);
    const path = process.env.PATH;
    process.env.PATH = `${bin}:${path}`;
    try {
      await action();
    } finally {
      process.env.PATH = path;
    }
    return readFileSync(count, 'utf8').split('\n').length - 1;
  };
  it('tries git fetch again', async () => {
    const { run } = setup();
    assert.equal(await flaky(2, run), 3);
  });
  it('gives up after four failed fetches', async () => {
    const { run } = setup();
    assert.equal(await flaky(9, () => assert.rejects(run(), /fetch/)), 4);
  });
});
