// Builds both flavours and zips each into dist-zips/ (needs the `zip` command, present on ubuntu runners and macOS):
//   morph-extension-<version>-dev.zip    development build with its stable key, for "Load unpacked" tests
//   morph-extension-<version>-store.zip  Chrome Web Store build, to upload
// The development zip always opens the production Morph: MORPH_ORIGIN is ignored here on purpose.
import { execFileSync } from "node:child_process";
import { mkdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import process, { stdout } from "node:process";

const { version } = JSON.parse(await readFile("package.json", "utf8"));
const out = path.resolve("dist-zips");
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

const env = { ...process.env };
delete env["MORPH_ORIGIN"];
for (const [flavour, args] of [
  ["dev", ["build.mjs"]],
  ["store", ["build.mjs", "--store"]],
]) {
  execFileSync(process.execPath, args, { env, stdio: "inherit" });
  const zip = path.join(out, `morph-extension-${version}-${flavour}.zip`);
  // -X: no extra file attributes; -r from inside dist so manifest.json sits at the root of the archive.
  execFileSync("zip", ["-qrX", zip, "."], { cwd: "dist", stdio: "inherit" });
  stdout.write(`wrote ${zip}\n`);
}
await rm("dist", { recursive: true, force: true });
