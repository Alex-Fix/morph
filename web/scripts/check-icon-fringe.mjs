// Reports light, semi-transparent fringe pixels in the raster icons (the "halo" seen on dark backgrounds).
// Usage: node scripts/check-icon-fringe.mjs [--verify]   (--verify exits 1 when any file has a light fringe or off-colour edge)
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join, relative } from "node:path";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TILE = [0x0e, 0x4f, 0x4a];
const FILES = [
  "web/public/favicon.ico",
  "web/public/icons/favicon-32.png",
  "web/public/icons/favicon-96.png",
  "web/public/icons/icon-192.png",
  "web/public/icons/icon-512.png",
  "web/public/icons/apple-touch-icon.png",
  "web/public/icons/maskable-512.png",
  "extension/icons/icon-16.png",
  "extension/icons/icon-32.png",
  "extension/icons/icon-48.png",
  "extension/icons/icon-128.png",
];
const LIGHT = 0.6; // relative luminance above this on a semi-transparent pixel is a light fringe
const OFF = 40; // straight RGB further than this from the tile colour on a visible edge pixel is a wrong-matte edge
const MIN_ALPHA = 16; // below this the pixel is invisible

const lum = (r, g, b) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

/** Splits an ICO into its embedded PNG images. */
function icoImages(buf) {
  const n = buf.readUInt16LE(4);
  const out = [];
  for (let i = 0; i < n; i++) {
    const size = buf.readUInt32LE(6 + i * 16 + 8);
    const off = buf.readUInt32LE(6 + i * 16 + 12);
    out.push(buf.subarray(off, off + size));
  }
  return out;
}

async function analyse(png) {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let semi = 0, light = 0, off = 0;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a === 0 || a === 255) continue;
    semi++;
    if (a < MIN_ALPHA) continue;
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    if (lum(r, g, b) > LIGHT) light++;
    // Edge pixels of the tile must keep the tile colour; mark edges carry the cream/mint colours and are excluded by looking at dark-to-tile only.
    if (Math.max(Math.abs(r - TILE[0]), Math.abs(g - TILE[1]), Math.abs(b - TILE[2])) > OFF && lum(r, g, b) < 0.3) off++;
  }
  return { size: `${String(info.width)}x${String(info.height)}`, semi, light, off };
}

let bad = 0;
console.log("file".padEnd(40), "size".padEnd(9), "semi-transparent".padEnd(17), "light fringe".padEnd(13), "off-colour edge");
for (const f of FILES) {
  const buf = await readFile(join(root, f));
  const images = f.endsWith(".ico") ? icoImages(buf) : [buf];
  for (const img of images) {
    const r = await analyse(img);
    if (r.light > 0 || r.off > 0) bad++;
    console.log(relative(root, join(root, f)).padEnd(40), r.size.padEnd(9), String(r.semi).padEnd(17), String(r.light).padEnd(13), r.off);
  }
}
if (bad > 0 && process.argv.includes("--verify")) {
  console.error(`${String(bad)} image(s) have a fringe`);
  process.exit(1);
}
