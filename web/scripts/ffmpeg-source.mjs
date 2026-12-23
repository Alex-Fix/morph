// Collects the complete source of the GPL video and audio engine (@ffmpeg/core) into one archive, from the fixed commits in
// src/licences/ffmpeg-source.json. It publishes nothing. How and when to publish: src/licences/README.md.
//   node scripts/ffmpeg-source.mjs [output folder]      default: dist/ffmpeg-source (ignored by git)
// Needs git, tar and xz, about 700 MB of free disk space and a connection to github.com.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, lstatSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { archiveReadme } from './licences-lib.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(process.argv[2] ?? join(root, 'dist/ffmpeg-source'));
const listFile = join(root, 'src/licences/ffmpeg-source.json');
const source = JSON.parse(readFileSync(listFile, 'utf8'));
const installed = JSON.parse(readFileSync(join(root, 'node_modules/@ffmpeg/core/package.json'), 'utf8')).version;
if (installed !== source.version) throw new Error(`ffmpeg-source.json is for @ffmpeg/core ${source.version}, but ${installed} is installed.`);

// Commit times must not depend on this computer: every file gets the date of the engine's release.
const DATE = '2025-01-07 10:13:14 UTC';
const git = (dir, ...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', maxBuffer: 1 << 28 });
const sha256 = (file) => new Promise((ok, no) => { const h = createHash('sha256'); createReadStream(file).on('error', no).on('data', (d) => h.update(d)).on('end', () => ok(h.digest('hex'))); });
function* walk(dir) {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (lstatSync(p).isDirectory()) yield* walk(p);
    else yield p;
  }
}

const top = source.archive.name.replace(/\.tar\.xz$/, '');
const cache = join(out, 'git');
const tree = join(out, top);
rmSync(tree, { recursive: true, force: true });
mkdirSync(tree, { recursive: true });
for (const p of source.parts) {
  const repo = join(cache, `${p.dir}.git`);
  if (!existsSync(repo)) {
    mkdirSync(repo, { recursive: true });
    git(repo, 'init', '-q', '--bare');
  }
  try { git(repo, 'cat-file', '-e', `${p.commit}^{tree}`); } catch { git(repo, 'fetch', '-q', '--depth', '1', `${p.repo}.git`, p.commit); }
  // git names a commit by the hash of its content, so asking for the commit is also the check that nothing was changed.
  if (git(repo, 'rev-parse', `${p.commit}^{commit}`).trim() !== p.commit) throw new Error(`${p.dir}: not the expected commit`);
  const missing = git(repo, 'ls-tree', '-r', p.commit).split('\n').filter((l) => l.startsWith('160000')).map((l) => l.split('\t')[1]);
  const unexpected = missing.filter((m) => !(p.skippedSubmodules ?? []).includes(m));
  if (unexpected.length) throw new Error(`${p.dir} has submodules that are not in the archive: ${unexpected.join(', ')}`);
  // Unpacked with an index of its own instead of "git archive", which would leave out files marked export-ignore.
  mkdirSync(join(tree, p.dir));
  execFileSync('git', ['--git-dir', repo, '--work-tree', join(tree, p.dir), '-c', 'core.autocrlf=false', 'checkout', '-q', '-f', p.commit, '--', '.'], { env: { ...process.env, GIT_INDEX_FILE: join(repo, 'morph-index') } });
  rmSync(join(repo, 'morph-index'), { force: true });
  console.log(`${p.dir}  ${p.commit}`);
}
writeFileSync(join(tree, 'README.txt'), archiveReadme(source));
writeFileSync(join(tree, 'sources.json'), JSON.stringify({ version: source.version, parts: source.parts }, null, 2) + '\n');
const sums = [];
for (const f of walk(tree)) if (lstatSync(f).isFile()) sums.push(`${await sha256(f)}  ${relative(tree, f)}`);
writeFileSync(join(tree, 'SHA256SUMS'), sums.join('\n') + '\n');

const file = join(out, source.archive.name);
execFileSync('tar', ['--sort=name', '--format=posix', '--pax-option=exthdr.name=%d/PaxHeaders/%f,delete=atime,delete=ctime', `--mtime=${DATE}`, '--owner=0', '--group=0', '--numeric-owner', '--mode=u+rw,go+r,go-w', '-C', out, '-cf', `${file}.tar`, top]);
// One thread and a fixed level, so the same input gives the same file (with the same version of xz).
execFileSync('xz', ['-T1', '-6', '-f', `${file}.tar`]);
renameSync(`${file}.tar.xz`, file);
rmSync(tree, { recursive: true, force: true });
const sum = await sha256(file);
writeFileSync(`${file}.sha256`, `${sum}  ${source.archive.name}\n`);
console.log(`\n${file}\n${(statSync(file).size / 1048576).toFixed(1)} MB, ${sums.length} files\nsha256 ${sum}`);
if (source.archive.sha256 && source.archive.sha256 !== sum) {
  console.error('This is not the hash in ffmpeg-source.json. A different version of tar or xz can cause that; compare SHA256SUMS inside the archives.');
  process.exit(1);
}
