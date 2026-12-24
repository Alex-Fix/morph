// The licence texts that go into the container images (web/docker/licences, server/licences; how to: docs/docker-images.md).
//   node scripts/image-licences.mjs           checks that every text is the file that was downloaded (scripts/image-licences.test.mjs does the same)
//   node scripts/image-licences.mjs --fetch   downloads the texts again from the addresses in sources.json and records their hashes
// sources.json: file name -> { url, sha256 }. For a new text add the file name and { "url": "..." }, then run --fetch. Never type or edit a text.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const FOLDERS = ['web/docker/licences', 'server/licences'];
const sha = (data) => createHash('sha256').update(data).digest('hex');

/** What is wrong with the texts of one folder. */
export function textProblems(folder) {
  const dir = join(root, folder);
  const sources = JSON.parse(readFileSync(join(dir, 'sources.json'), 'utf8'));
  const problems = [];
  for (const [name, { sha256 }] of Object.entries(sources)) {
    const file = join(dir, 'texts', name);
    if (!existsSync(file)) problems.push(`${folder}/texts/${name} is missing`);
    else if (sha(readFileSync(file)) !== sha256) problems.push(`${folder}/texts/${name} is not the file that was downloaded`);
  }
  for (const name of readdirSync(join(dir, 'texts'))) if (!sources[name]) problems.push(`${folder}/texts/${name} has no address in sources.json`);
  return problems;
}

async function fetchTexts(folder) {
  const path = join(root, folder, 'sources.json');
  const sources = JSON.parse(readFileSync(path, 'utf8'));
  for (const [name, source] of Object.entries(sources)) {
    const res = await fetch(source.url);
    if (!res.ok) throw new Error(`${res.status} for ${source.url}`);
    const data = Buffer.from(await res.arrayBuffer());
    writeFileSync(join(root, folder, 'texts', name), data);
    source.sha256 = sha(data);
  }
  writeFileSync(path, JSON.stringify(sources, null, 2) + '\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === '--fetch') for (const folder of FOLDERS) await fetchTexts(folder);
  const problems = FOLDERS.flatMap(textProblems);
  if (problems.length) {
    console.error(`Licence texts of the images:\n - ${problems.join('\n - ')}`);
    process.exit(1);
  }
  console.log('The licence texts of the images are the ones that were downloaded.');
}
