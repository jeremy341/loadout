"""Builds 19 runtime sprites in apps/landing/public/loadout/sprites/ from their large source renders.

The sources (docs/design/references/2026-10-06/final-pixel-icons/source/) are anti-aliased image-model renders, up to 1254 px. The
first runtime sprites were shrunk from them with a smoothing filter, so every edge carried hundreds of half-transparent pixels. This
script replaces that: each source is cut to its drawing, placed in the same box the earlier sprite filled (BOX below, so size and
position are unchanged), and every 32 px cell takes the one house colour most of its source area uses.

  - Every pixel ends up fully opaque or fully transparent.
  - Only five colours are used, the house palette: ink, plate, yellow, darker yellow and light yellow.
  - A cell that is at least 40% ink becomes ink, so thin outlines survive the shrink.

The sprites stay 32 by 32 with one-pixel detail. They cannot be drawn on the 16 by 16 grid of the one-bit icons without losing the
detail of the cap, globe, hoodie, gift and the others, so they are not doubled pixels. They still scale by whole numbers.

  python assets/editable/icons/build-source-sprites.py [output folder]    (default: apps/landing/public/loadout/sprites)
"""
import os
import sys

import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
SOURCES = os.path.join(ROOT, "docs", "design", "references", "2026-10-06", "final-pixel-icons", "source")
DEFAULT_OUT = os.path.join(ROOT, "apps", "landing", "public", "loadout", "sprites")

# ink, plate, yellow, darker yellow, light yellow (the colours of the one-bit icons and the track icons)
PALETTE = np.array([(0x0E, 0x12, 0x15), (0x22, 0x2A, 0x30), (0xFD, 0xCF, 0x03), (0xC9, 0x92, 0x05), (0xFF, 0xF0, 0x8A)])
INK = 0
INK_SHARE = 0.4

# runtime name: (source name, box the drawing fills in the cell as x0, y0, x1, y1, and the sprite size if it is not 32)
BOX = {
    "arrow-right": ("arrow-right", (5, 7, 29, 26)),
    "cap": ("graduation-cap", (3, 5, 29, 26)),
    "check": ("checkmark", (3, 5, 29, 27)),
    "cloud": ("cloud", (2, 8, 28, 25)),
    "code": ("code", (4, 7, 30, 27)),
    "cross": ("cross", (3, 3, 29, 29)),
    "document": ("document", (5, 2, 30, 29)),
    "domain": ("dev-badge", (3, 8, 29, 23)),
    "down": ("double-down-chevrons", (2, 2, 28, 30)),
    "faq-chevron": ("right-chevron", (5, 2, 26, 30)),
    "flask": ("flask", (5, 2, 28, 30)),
    "gift": ("gift", (4, 3, 29, 27)),
    "globe": ("globe", (3, 2, 29, 25)),
    "hoodie": ("hoodie", (3, 4, 29, 28)),
    "layers": ("layers", (4, 2, 29, 27)),
    "list": ("list", (4, 6, 28, 26)),
    "people": ("worker-team", (6, 12, 58, 52), 64),  # three workers need more than 32 px: a 64 by 64 sprite
    "ticket": ("ticket", (3, 8, 29, 24)),
    "xp-star": ("xp-star", (2, 3, 30, 29)),
}


def build(source_name, box, size=32):
    source = np.array(Image.open(os.path.join(SOURCES, f"{source_name}-source.png")).convert("RGBA"))
    solid = source[..., 3] >= 128
    ys, xs = np.where(solid)
    source = source[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    solid = source[..., 3] >= 128
    height, width = source.shape[:2]
    rgb = source[..., :3].reshape(-1, 1, 3).astype(int)
    nearest = ((rgb - PALETTE[None, :, :]) ** 2).sum(-1).argmin(1).reshape(height, width)
    x0, y0, x1, y1 = box
    cols, rows = x1 - x0, y1 - y0
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    for cy in range(rows):
        for cx in range(cols):
            ya, yb = cy * height // rows, (cy + 1) * height // rows
            xa, xb = cx * width // cols, (cx + 1) * width // cols
            area = solid[ya:yb, xa:xb]
            if area.mean() < 0.5:
                continue
            counts = np.bincount(nearest[ya:yb, xa:xb][area], minlength=len(PALETTE))
            colour = INK if counts[INK] >= INK_SHARE * counts.sum() else int(counts.argmax())
            out.putpixel((x0 + cx, y0 + cy), tuple(int(v) for v in PALETTE[colour]) + (255,))
    return out


def main():
    target = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_OUT
    os.makedirs(target, exist_ok=True)
    for name, (source_name, box, *size) in BOX.items():
        build(source_name, box, *size).save(os.path.join(target, f"{name}.png"))
    print(f"wrote {len(BOX)} sprites to {target}")


if __name__ == "__main__":
    main()
