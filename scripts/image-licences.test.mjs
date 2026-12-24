// Tests of the licence lists inside the container images: node --test scripts/image-licences.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { FOLDERS, textProblems } from './image-licences.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const temp = mkdtempSync(join(tmpdir(), 'morph-licences-'));
after(() => rmSync(temp, { recursive: true, force: true }));
let number = 0;
const folder = () => join(temp, String(++number));
const write = (path, text) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); return path; };
const run = (script, ...args) => runWith({}, script, ...args);
const runWith = (env, script, ...args) => {
  const { status, stdout, stderr } = spawnSync('sh', [join(root, script), ...args], { encoding: 'utf8', env: { ...process.env, SOURCE_IMAGE: '', ...env } });
  return { status, stdout, stderr };
};
/** The rows of a table: [name, column, ...]. */
const rows = (path) => readFileSync(join(root, path), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split('|').map((c) => c.trim()));

describe('committed texts and tables', () => {
  for (const path of FOLDERS) it(`${path}: every text is the downloaded file, with an address`, () => assert.deepEqual(textProblems(path), []));

  it('the web table names only texts that exist, and every text is used', () => {
    const used = rows('web/docker/licences/packages.txt').flatMap(([name, licence, texts]) => {
      assert.ok(licence && texts, name);
      return texts.split(' ');
    });
    const script = readFileSync(join(root, 'web/docker/packages.sh'), 'utf8'); // names the texts of the start scripts itself
    for (const f of new Set(used)) assert.ok(existsSync(join(root, 'web/docker/licences/texts', f)), f);
    for (const f of readdirSync(join(root, 'web/docker/licences/texts'))) assert.ok(used.includes(f) || script.includes(f), `${f} is not used`);
  });

  it('every NuGet package that ships has a text, and every package of the API is in the table', () => {
    const table = rows('server/licences/nuget.txt');
    for (const [name, licence, use, texts] of table) {
      assert.ok(licence, name);
      assert.ok(use === 'build' ? !texts : use === 'binary' && texts, name);
      for (const t of (texts || '').split(' ').filter((t) => t.startsWith('texts/'))) assert.ok(existsSync(join(root, 'server/licences', t)), t);
    }
    const project = readFileSync(join(root, 'server/src/Morph.Api/Morph.Api.csproj'), 'utf8');
    for (const [, name] of project.matchAll(/<PackageReference Include="([^"]+)"/g)) assert.ok(table.some(([n]) => n === name.toLowerCase()), name);
  });

  it('the tables have no package twice', () => {
    for (const path of ['web/docker/licences/packages.txt', 'server/licences/ubuntu.txt', 'server/licences/nuget.txt']) {
      const names = rows(path).map(([n]) => n);
      assert.deepEqual(names, [...new Set(names)], path);
    }
  });
});

describe('web/docker/packages.sh', () => {
  const apk = (list) => list.map(([name, version, licence, commit = 'abc123']) => `C:Q1x=\nP:${name}\nV:${version}\nA:x86_64\nU:https://example.test/${name}\nL:${licence}\no:${name}-src\nm:A Person <a@example.test>\n${commit ? `c:${commit}\n` : ''}F:usr/bin\nR:${name}\na:0:0:755\nZ:Q1y=\n\n`).join('');
  const licences = (table, texts = { 'one.txt': 'text one\n', 'two.txt': 'text two\n' }) => {
    const dir = folder();
    write(join(dir, 'packages.txt'), table);
    for (const [name, text] of Object.entries(texts)) write(join(dir, 'texts', name), text);
    return dir;
  };
  const table = '# a comment\n\nmusl  | MIT                    | one.txt\nnginx | 2-clause BSD-like license | one.txt two.txt  \n';
  const list = (before, now, dir = licences(table)) => {
    const out = folder();
    const result = run('web/docker/packages.sh', write(folder(), before), write(folder(), now), dir, out);
    return { ...result, out, text: existsSync(join(out, 'PACKAGES.txt')) ? readFileSync(join(out, 'PACKAGES.txt'), 'utf8') : '' };
  };
  const old = apk([['musl', '1.0-r0', 'MIT'], ['nginx', '1.30.9-r1', '2-clause BSD-like license', '']]);

  it('lists the installed packages, the replaced ones and the texts', () => {
    const { status, stderr, text, out } = list(old, apk([['musl', '1.0-r1', 'MIT', 'def456'], ['nginx', '1.30.9-r1', '2-clause BSD-like license', '']]));
    assert.equal(stderr, '');
    assert.equal(status, 0);
    const [installed, rest] = text.split('Replaced by a newer version');
    const [replaced] = rest.split('Not from a package');
    assert.match(installed, /^musl 1\.0-r1\n {4}Licence: MIT\n {4}Texts: {3}one\.txt\n/m);
    assert.match(installed, /package "musl-src" of Alpine Linux, recipe in https:\/\/github\.com\/alpinelinux\/aports\/tree\/def456$/m);
    assert.match(installed, /^nginx 1\.30\.9-r1\n {4}Licence: 2-clause BSD-like license\n {4}Texts: {3}one\.txt two\.txt\n/m);
    assert.match(installed, /Source: {2}https:\/\/nginx\.org\/download\/nginx-1\.30\.9\.tar\.gz, package recipes in https:\/\/github\.com\/nginx\/pkg-oss\/tree\/1\.30\.9-1$/m);
    assert.match(replaced, /^musl 1\.0-r0$/m);
    assert.doesNotMatch(replaced, /^nginx/m);
    assert.equal(readFileSync(join(out, 'texts/two.txt'), 'utf8'), 'text two\n');
  });
  it('says so when nothing was replaced', () => {
    const { status, text } = list(old, old);
    assert.equal(status, 0);
    assert.match(text, /-\n\nNone\.\n/);
  });
  it('reads a database without an empty line at the end', () => {
    const { status, text } = list(old.trimEnd(), old.trimEnd());
    assert.equal(status, 0);
    assert.match(text, /^nginx 1\.30\.9-r1$/m);
  });

  it('names the source image of a release, and says so when there is none', () => {
    const source = (env) => {
      const out = folder();
      const db = write(folder(), old);
      assert.equal(runWith(env, 'web/docker/packages.sh', db, db, licences(table), out).status, 0);
      return readFileSync(join(out, 'SOURCE.txt'), 'utf8');
    };
    assert.match(source({ SOURCE_IMAGE: 'ghcr.io/a/morph-sources:1.2.3' }), /^ {4}ghcr\.io\/a\/morph-sources:1\.2\.3\n/m);
    assert.match(source({ SOURCE_IMAGE: '' }), /no source image belongs to it/);
  });

  const stops = (what, before, now, expected, dir) => it(`stops for ${what}`, () => {
    const { status, stderr } = list(before, now, dir);
    assert.notEqual(status, 0);
    assert.match(stderr, expected);
  });
  stops('a package without a known source', old, apk([['musl', '2.0-r0', 'MIT', '']]), /musl 2\.0-r0 names no source commit/);
  stops('an unknown package', old, old + apk([['curl', '8.0-r0', 'curl']]), /curl 8\.0-r0 \(licence: curl\) is not in/);
  stops('an unknown package that only the base image had', old + apk([['curl', '8.0-r0', 'curl']]), old, /curl 8\.0-r0/);
  stops('another licence', old, apk([['musl', '2.0-r0', 'GPL-3.0-only']]), /musl 2\.0-r0 has the licence "GPL-3\.0-only"/);
  stops('a package without a licence', old, apk([['musl', '2.0-r0', '']]), /musl 2\.0-r0 has the licence ""/);
  stops('a missing text', old, old, /texts\/two\.txt \(for nginx\) is missing/, licences(table, { 'one.txt': 'x' }));
  stops('an empty text', old, old, /texts\/two\.txt \(for nginx\) is missing or empty/, licences(table, { 'one.txt': 'x', 'two.txt': '' }));
  stops('an entry without a text', old, old, /musl has no licence text/, licences(table.replace(/one\.txt$/m, '')));
  stops('a broken line in the table', old, old, /cannot read this line of packages\.txt: musl MIT/, licences(`${table}musl MIT\n`));
  stops('an empty package database', old, '', /no packages found/);
  stops('an empty package database of the base image', '', old, /no packages found/);
});

describe('server/licences/packages.sh', () => {
  const hash = (text) => spawnSync('sha256sum', { input: text, encoding: 'utf8' }).stdout.split(' ')[0];
  const copyright = "License: GPL-2+\n See `/usr/share/common-licenses/GPL-2' and /usr/share/common-licenses/GPL.\n";
  const nuspec = (licence) => `<package><metadata><license type="expression">${licence}</license><copyright>Someone</copyright><repository type="git" url="https://example.test/r" commit="abc" /></metadata></package>`;
  /** A small base image, NuGet folder and set of tables; `change` edits it before the script runs. */
  const list = (change = () => {}, env = {}) => {
    const dir = folder();
    const at = (...p) => join(dir, ...p);
    write(at('base/var/lib/dpkg/status'), 'Package: libc6\nSource: glibc\nVersion: 2.43-2\nDescription: x\n more\n\nPackage: libbig\nSource: big (1:9.0)\nVersion: 1.0\n');
    write(at('base/usr/share/doc/libc6/copyright'), copyright);
    write(at('base/usr/share/doc/libbig/copyright'), 'License: MIT\n');
    write(at('common/GPL-2'), 'gpl 2\n');
    write(at('common/GPL'), 'gpl 3\n');
    write(at('common/Apache-2.0'), 'apache\n');
    write(at('nuget/dapper/2.1/dapper.nuspec'), nuspec('Apache-2.0'));
    write(at('nuget/ms.runtime.linux-arm64/11.0/ms.runtime.linux-arm64.nuspec'), nuspec('MIT'));
    write(at('nuget/ms.runtime.linux-arm64/11.0/NOTICES.TXT'), 'notices\n');
    write(at('nuget/ms.compiler/11.0/ms.compiler.nuspec'), nuspec('MIT'));
    write(at('tables/ubuntu.txt'), `# c\nlibc6  | LGPL | ${hash(copyright)}\nlibbig | MIT | ${hash('License: MIT\n')}\n`);
    write(at('tables/nuget.txt'), 'dapper | Apache-2.0 | binary | texts/dapper.txt common:Apache-2.0\nms.runtime.linux-* | MIT | binary | package:NOTICES.TXT\nms.compiler | MIT | build |\n');
    write(at('tables/texts/dapper.txt'), 'dapper\n');
    change(at);
    const result = runWith(env, 'server/licences/packages.sh', at('base'), at('nuget'), at('common'), at('tables'), at('out'));
    return { ...result, at, text: readFileSync(at('out/usr/share/licenses/morph/PACKAGES.txt'), 'utf8') };
  };

  it('lists the Ubuntu and NuGet packages and copies their texts', () => {
    const { status, stderr, text, at } = list();
    assert.equal(stderr, '');
    assert.equal(status, 0);
    assert.match(text, /^libc6 2\.43-2\n {4}Licence: LGPL\n {4}Texts: {3}\/usr\/share\/doc\/libc6\/copyright\n {4}Source: {2}https:\/\/launchpad\.net\/ubuntu\/\+source\/glibc\/2\.43-2$/m);
    assert.match(text, /\+source\/big\/1:9\.0$/m);
    assert.match(text, /^dapper 2\.1\n {4}Licence: Apache-2\.0 \(Someone\)\n {4}Texts: {3}texts\/dapper\.txt \/usr\/share\/common-licenses\/Apache-2\.0\n {4}Source: {2}https:\/\/example\.test\/r, commit abc$/m);
    assert.match(text, /^ms\.runtime\.linux-arm64 11\.0$/m);
    assert.doesNotMatch(text, /ms\.compiler/);
    assert.deepEqual(readdirSync(at('out/usr/share/common-licenses')).sort(), ['Apache-2.0', 'GPL', 'GPL-2']);
    assert.equal(readFileSync(at('out/usr/share/licenses/morph/texts/ms.runtime.linux-arm64-NOTICES.TXT'), 'utf8'), 'notices\n');
  });

  it('names the source image of a release, and says so when there is none', () => {
    const source = (env) => readFileSync(list(() => {}, env).at('out/usr/share/licenses/morph/SOURCE.txt'), 'utf8');
    assert.match(source({ SOURCE_IMAGE: 'ghcr.io/a/morph-sources:1.2.3' }), /^ {4}ghcr\.io\/a\/morph-sources:1\.2\.3\n/m);
    assert.match(source({}), /no source image belongs to it/);
  });

  const stops = (what, change, expected) => it(`stops for ${what}`, () => {
    const { status, stderr } = list(change);
    assert.notEqual(status, 0);
    assert.match(stderr, expected);
  });
  stops('an unknown Ubuntu package', (at) => write(at('base/var/lib/dpkg/status'), 'Package: curl\nVersion: 8\n'), /curl 8 is not in server\/licences\/ubuntu\.txt/);
  stops('a changed copyright file', (at) => write(at('base/usr/share/doc/libc6/copyright'), 'other\n'), /the copyright file of libc6 2\.43-2 changed \(sha256 now [0-9a-f]{64}\)/);
  stops('a missing copyright file', (at) => rmSync(at('base/usr/share/doc/libc6'), { recursive: true }), /libc6 2\.43-2 has no copyright file/);
  stops('a missing common licence text', (at) => rmSync(at('common/GPL-2')), /common licence text GPL-2 \(for libc6\) is missing/);
  stops('an empty package list', (at) => write(at('base/var/lib/dpkg/status'), ''), /no packages found in the dpkg status file/);
  stops('an unknown NuGet package', (at) => cpSync(at('nuget/dapper/2.1/dapper.nuspec'), at('nuget/newton/1.0/newton.nuspec')), /newton 1\.0 is not in server\/licences\/nuget\.txt/);
  stops('another NuGet licence', (at) => write(at('nuget/dapper/2.1/dapper.nuspec'), nuspec('GPL-3.0-only')), /dapper 2\.1 has the licence "GPL-3\.0-only"/);
  stops('a missing notice file of a NuGet package', (at) => rmSync(at('nuget/ms.runtime.linux-arm64/11.0/NOTICES.TXT')), /package:NOTICES\.TXT \(for ms\.runtime\.linux-arm64 11\.0\) is missing/);
  stops('no NuGet packages', (at) => rmSync(at('nuget'), { recursive: true }), /no NuGet packages found/);
});
