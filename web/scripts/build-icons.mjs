// Renders the transparent raster icons from the SVG sources with true (straight, non-premultiplied) alpha.
// Usage: node scripts/build-icons.mjs   then   node scripts/check-icon-fringe.mjs --verify
// Not generated here: apple-touch-icon.png, maskable-512.png (opaque full-bleed) and og-image.png.
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (p) => readFile(join(root, p));
const favicon = await read("web/public/favicon.svg");
const icon = await read("web/public/icons/icon.svg");

/** Renders at 4x then downsamples so edges are antialiased by coverage only. */
const render = (svg, size) => sharp(svg, { density: (72 * size * 4) / 512 }).resize(size, size, { kernel: "lanczos3" }).ensureAlpha().png({ compressionLevel: 9 }).toBuffer();

const out = [
  ["web/public/icons/icon-192.png", icon, 192],
  ["web/public/icons/icon-512.png", icon, 512],
  ["web/public/icons/favicon-32.png", favicon, 32],
  ["web/public/icons/favicon-96.png", favicon, 96], // for search results: Google asks for a multiple of 48
  ["extension/icons/icon-16.png", favicon, 16],
  ["extension/icons/icon-32.png", favicon, 32],
  ["extension/icons/icon-48.png", favicon, 48],
  ["extension/icons/icon-128.png", favicon, 128],
];
for (const [file, svg, size] of out) await writeFile(join(root, file), await render(svg, size));

// favicon.ico: three PNG images (16, 32, 48).
const sizes = [16, 32, 48];
const pngs = await Promise.all(sizes.map((s) => render(favicon, s)));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
sizes.forEach((s, i) => {
  const o = 6 + i * 16;
  head[o] = s; head[o + 1] = s;
  head.writeUInt16LE(1, o + 4);
  head.writeUInt16LE(32, o + 6);
  head.writeUInt32LE(pngs[i].length, o + 8);
  head.writeUInt32LE(offset, o + 12);
  offset += pngs[i].length;
});
await writeFile(join(root, "web/public/favicon.ico"), Buffer.concat([head, ...pngs]));
