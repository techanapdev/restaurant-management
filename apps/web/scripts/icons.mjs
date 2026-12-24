// Draw the app icons (PNG) from public/icon.svg. Run after changing it: node scripts/icons.mjs
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.resolve("next/package.json"));
const sharp = require("sharp");
const svg = readFileSync("public/icon.svg", "utf8");
// Phones cut their own corners: square, with the drawing inside the safe middle.
const square = svg.replace(' rx="4"', "").replace('viewBox="0 0 32 32"', 'viewBox="-3 -3 38 38"').replace('width="32" height="32"', 'x="-3" y="-3" width="38" height="38"');
const draw = (from, size, to) => sharp(Buffer.from(from), { density: (72 * size) / 32 }).resize(size, size).png({ compressionLevel: 9 }).toFile(to);

await Promise.all([
  draw(svg, 192, "public/icon-192.png"),
  draw(svg, 512, "public/icon-512.png"),
  draw(square, 512, "public/icon-maskable.png"),
  draw(square, 180, "src/app/apple-icon.png"),
]);
