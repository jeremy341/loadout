#!/usr/bin/env bash
# Tests check-sprites.cjs against a temporary repository: it must fail when there are no sprites, when a sprite has a
# half-transparent pixel, or when it has far too many colours, and pass for flat pixel art.
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
check="${script_dir}/check-sprites.cjs"
png="${script_dir}/../../assets/editable/mole/png.cjs"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
folder="$tmp/apps/landing/public/loadout/sprites"
mkdir -p "$folder"

# write_png <name> <js expression for the alpha of pixel i> <js expression for the red of pixel i>
write_png() {
  node -e '
    const fs = require("fs"), K = require(process.argv[1]);
    const rgba = Buffer.alloc(8 * 8 * 4);
    for (let i = 0; i < 64; i++) {
      rgba[i * 4] = Number(eval(process.argv[4]));
      rgba[i * 4 + 1] = 200; rgba[i * 4 + 2] = 10;
      rgba[i * 4 + 3] = Number(eval(process.argv[3]));
    }
    fs.writeFileSync(process.argv[2], K.encode(8, 8, rgba));
  ' "$png" "$folder/$1.png" "$2" "$3"
}

if SPRITES_ROOT="$tmp" node "$check" 2>/dev/null; then
  echo "expected the check to fail when there are no sprites" >&2
  exit 1
fi

write_png flat "i % 2 ? 255 : 0" "250"
SPRITES_ROOT="$tmp" node "$check"

write_png soft "i === 5 ? 128 : 255" "250"
if SPRITES_ROOT="$tmp" node "$check" 2>/dev/null; then
  echo "expected the check to fail for a half-transparent pixel" >&2
  exit 1
fi

write_png many "255" "i * 4"
rm "$folder/soft.png"
if SPRITES_ROOT="$tmp" node "$check" 2>/dev/null; then
  echo "expected the check to fail for too many colours" >&2
  exit 1
fi

rm "$folder/many.png"
SPRITES_ROOT="$tmp" node "$check"
echo "check-sprites: ok"
