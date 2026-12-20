# Tidies the finer 32 by 32 icon sprites without redrawing them: a highlight or shade pixel that has no neighbour of its own colour
# (left over from shrinking the large renders) takes the colour most of its four neighbours have. Ink is never touched, so outlines and
# glyphs stay as drawn, and every pixel stays fully opaque or fully transparent.
# Run by hand (needs Pillow): python assets/editable/icons/clean-sprites.py [output folder]
import sys
from collections import Counter
from pathlib import Path

from PIL import Image

SPRITES = Path(__file__).resolve().parents[3] / "apps" / "landing" / "public" / "loadout" / "sprites"
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else SPRITES
NAMES = ["cap", "check", "cloud", "code", "document", "list", "ticket", "xp-star", "cardputer", "probe"]
INK = (14, 18, 21)


def clean(im):
    px = im.load()
    changed = 0
    for _ in range(2):
        edits = {}
        for y in range(32):
            for x in range(32):
                c = px[x, y]
                if c[3] == 0 or c[:3] == INK:
                    continue
                near = [px[x + dx, y + dy] for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)) if 0 <= x + dx < 32 and 0 <= y + dy < 32]
                solid = [q for q in near if q[3] > 0]
                if any(q == c for q in solid) or len(solid) < 3:
                    continue
                best, count = Counter(q for q in solid if q[:3] != INK).most_common(1)[0] if any(q[:3] != INK for q in solid) else (None, 0)
                if best is not None and count >= 2:
                    edits[(x, y)] = best
        for (x, y), v in edits.items():
            px[x, y] = v
        changed += len(edits)
    return changed


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for name in NAMES:
        im = Image.open(SPRITES / f"{name}.png").convert("RGBA")
        n = clean(im)
        im.save(OUT / f"{name}.png")
        print(name, n, "pixels tidied")


if __name__ == "__main__":
    main()
