// Fails when a pixel-art sprite has soft edges. The sprites in apps/landing/public/loadout (sprites, cursors, mole, icons) are
// pixel art, so every pixel must be fully opaque or fully transparent and the art must use a small set of flat colours. A
// half-transparent pixel or a long run of near-identical colours means the image was smoothed or scaled by a fraction, which makes
// the art blurry when it is shown larger. The Repository integrity job runs this on every pull request to main.
//   node .github/scripts/check-sprites.cjs
// SPRITES_ROOT points the check at another repository root (the test uses it).
const fs = require("fs");
const path = require("path");

const root = process.env.SPRITES_ROOT || path.join(__dirname, "..", "..");
const { decode } = require(path.join(__dirname, "..", "..", "assets", "editable", "mole", "png.cjs"));
const folders = ["sprites", "cursors", "mole", "icons"].map((name) => path.join("apps", "landing", "public", "loadout", name));
const MAX_COLOURS = 32; // the mole uses 22, the icons 6 or fewer

let failures = 0;
let checked = 0;
for (const folder of folders) {
  const dir = path.join(root, folder);
  if (!fs.existsSync(dir)) continue;
  for (const name of fs.readdirSync(dir).filter((file) => file.endsWith(".png")).sort()) {
    const file = path.join(folder, name);
    let image;
    try {
      image = decode(path.join(dir, name));
    } catch (error) {
      console.error(`::error file=${file}::Cannot read this PNG (${error.message}). Sprites are 8-bit palette, RGB or RGBA PNGs.`);
      failures++;
      continue;
    }
    checked++;
    const colours = new Set();
    let soft = 0;
    for (let i = 0; i < image.rgba.length; i += 4) {
      const alpha = image.rgba[i + 3];
      if (alpha !== 0 && alpha !== 255) soft++;
      else if (alpha === 255) colours.add((image.rgba[i] << 16) | (image.rgba[i + 1] << 8) | image.rgba[i + 2]);
    }
    if (soft > 0) {
      console.error(`::error file=${file}::${soft} half-transparent pixels. Pixel art must be fully opaque or fully transparent; redraw it on the pixel grid instead of smoothing or resizing it.`);
      failures++;
    }
    if (colours.size > MAX_COLOURS) {
      console.error(`::error file=${file}::${colours.size} colours (at most ${MAX_COLOURS}). Pixel art uses a small set of flat colours; a long tail of near-identical colours means the image was smoothed.`);
      failures++;
    }
  }
}

if (checked === 0) {
  console.error("::error::No sprites found to check. The folders under apps/landing/public/loadout moved; update .github/scripts/check-sprites.cjs.");
  process.exit(1);
}
if (failures > 0) process.exit(1);
console.log(`check-sprites: ${checked} sprites ok`);
