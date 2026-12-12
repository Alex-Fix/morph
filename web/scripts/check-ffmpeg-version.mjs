// Fails when the versioned ffmpeg folder name drifts from the installed packages.
import { readFileSync } from 'node:fs';

const version = (pkg) => JSON.parse(readFileSync(`node_modules/${pkg}/package.json`, 'utf8')).version;
const expected = `${version('@ffmpeg/core')}-${version('@ffmpeg/ffmpeg')}`;
const source = readFileSync('src/app/tools/video/domain/video-format.ts', 'utf8');
const angularJson = readFileSync('angular.json', 'utf8');

const errors = [];
if (!source.includes(`FFMPEG_CORE_VERSION = '${expected}'`)) errors.push(`video-format.ts: FFMPEG_CORE_VERSION must be '${expected}'`);
for (const out of [`"output": "ffmpeg/${expected}"`, `"output": "ffmpeg/${expected}/worker"`])
  if (!angularJson.includes(out)) errors.push(`angular.json: missing ${out}`);

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`ffmpeg assets versioned as ${expected}`);
