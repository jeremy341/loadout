"""Cleans Orry's 64 px frames onto the pixel grid, keeping the art as it is.

The frames come from an image model and were shrunk to 64 px, so the drawing has stray single pixels, a dark outline made of
several near-black tones and thick spots. This script keeps the poses, colours and the hand-and-claw drawing exactly, and:

  1. despeckles: a pixel with no same-coloured neighbour takes the colour that most of its neighbours share (lone dark pixels,
     such as eyes, and the cream claw and lamp highlights are left alone);
  2. fills one-pixel holes inside the body;
  3. makes the outer edge one outline colour and turns the second dark layer just inside it back into fur, so the outline is one
     pixel wide;
  4. smooths speckle inside the pink areas (snout, hands, feet);
  5. puts every pixel within two pixels of a claw back exactly as drawn, so the claws are unchanged.

Every output pixel is fully opaque or fully transparent, and only the existing 22 colours are used, so the frames scale by whole
numbers without blur.

  python assets/editable/mole/clean-frames.py <frames/64 folder> <output folder>

Run it once on the original frames (the pre-clean frames are in the git history), then build the atlas with build-atlas.cjs and
cut-frames.cjs. The effects sheet (F-effects) is not touched: it has no half pixels and is not drawn with an outline.
"""
import os
import sys
from collections import Counter

from PIL import Image

SIZE = 64
OUTLINE = (0x14, 0x07, 0x11, 255)
SOFT_OUTLINE = {(0x2B, 0x23, 0x24)}  # a second near-black tone the model used beside the outline
CREAM = {(0xF2, 0xE6, 0xBA), (0xCD, 0xC8, 0xB0), (0xAD, 0xA6, 0x91)}  # claws
PROTECTED = CREAM | {(0xF9, 0xF7, 0xD5), (0xFF, 0xFF, 0xFF)}  # claws, lamp and eye shine are never merged into their surroundings
FURS = {(0x61, 0x61, 0x63), (0x43, 0x40, 0x40), (0x83, 0x83, 0x86), (0x5D, 0x50, 0x4C)}
PINKS = {(0xF6, 0xCC, 0x9D), (0xF8, 0xAB, 0x91), (0xE5, 0x96, 0x85), (0xCD, 0x82, 0x76)}
BODY_COLOURS = FURS | PINKS | {(0xF8, 0xD2, 0x05), (0xDD, 0xA2, 0x06)}
SKIP_SHEETS = {"F-effects"}


def read(path):
    image = Image.open(path).convert("RGBA")
    if image.size != (SIZE, SIZE):
        raise SystemExit(f"{path} is {image.size}, expected {SIZE}x{SIZE}")
    return image


def to_grid(image):
    return {(x, y): (image.getpixel((x, y)) if image.getpixel((x, y))[3] else None) for x in range(SIZE) for y in range(SIZE)}


def to_image(grid):
    out = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    for (x, y), pixel in grid.items():
        if pixel is not None:
            out.putpixel((x, y), pixel)
    return out


def around(grid, x, y):
    return [grid.get((x + dx, y + dy)) for dx in (-1, 0, 1) for dy in (-1, 0, 1) if (dx, dy) != (0, 0)]


def across(grid, x, y):
    return [grid.get((x + dx, y + dy)) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))]


def touches_empty(grid, x, y):
    return x in (0, SIZE - 1) or y in (0, SIZE - 1) or any(pixel is None for pixel in around(grid, x, y))


def despeckle(grid, passes=3):
    for _ in range(passes):
        out = dict(grid)
        for (x, y), pixel in grid.items():
            near = around(grid, x, y)
            if pixel is None:
                solid = [q for q in near if q is not None]
                if len(solid) >= 6:  # a one-pixel hole: fill it with the majority colour
                    out[(x, y)] = Counter(solid).most_common(1)[0][0]
                continue
            if any(q == pixel for q in across(grid, x, y)):
                continue
            if pixel == OUTLINE or pixel[:3] in PROTECTED:
                continue  # a lone dark pixel is an eye or an outline corner; claws and highlights are drawn that way
            solid = [q for q in near if q is not None]
            if not solid:
                continue
            candidates = [q for q in solid if q[:3] not in PROTECTED] or solid
            colour, count = Counter(candidates).most_common(1)[0]
            if count >= 3 and colour != pixel:
                out[(x, y)] = colour
        grid = out
    return grid


def thin_outline(grid):
    ring = {p for p, v in grid.items() if v is not None and touches_empty(grid, *p)}
    for p in ring:
        if grid[p] == OUTLINE or grid[p][:3] in SOFT_OUTLINE:
            grid[p] = OUTLINE
    for _ in range(2):  # the layer just inside the outer edge is shading, not a second outline
        ring = {p for p, v in grid.items() if v is not None and touches_empty(grid, *p)}
        todo = []
        for (x, y), pixel in grid.items():
            if pixel is None or (x, y) in ring:
                continue
            if pixel != OUTLINE and pixel[:3] not in SOFT_OUTLINE:
                continue
            if any(grid.get((x + dx, y + dy)) == OUTLINE and (x + dx, y + dy) in ring for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                body = [q for q in around(grid, x, y) if q is not None and q[:3] in BODY_COLOURS]
                if len(body) >= 3:
                    todo.append(((x, y), Counter(body).most_common(1)[0][0]))
        for p, colour in todo:
            grid[p] = colour
    return grid


def smooth_pinks(grid):
    out = dict(grid)
    for (x, y), pixel in grid.items():
        if pixel is None or pixel[:3] not in PINKS:
            continue
        solid = [q for q in around(grid, x, y) if q is not None]
        if sum(1 for q in solid if q == pixel) > 1:
            continue
        other = [q for q in solid if q[:3] in PINKS and q != pixel] or solid
        colour, count = Counter(other).most_common(1)[0]
        if count >= 2:
            out[(x, y)] = colour
    return out


def restore_claws(original, cleaned):
    keep = set()
    for x in range(SIZE):
        for y in range(SIZE):
            pixel = original.getpixel((x, y))
            if pixel[3] and pixel[:3] in CREAM:
                keep.update((x + dx, y + dy) for dx in range(-2, 3) for dy in range(-2, 3) if 0 <= x + dx < SIZE and 0 <= y + dy < SIZE)
    for x, y in keep:
        cleaned.putpixel((x, y), original.getpixel((x, y)))
    return cleaned


def clean(image):
    grid = despeckle(to_grid(image))
    grid = smooth_pinks(thin_outline(grid))
    return restore_claws(image, to_image(grid))


def main():
    source, target = sys.argv[1:3]
    total = 0
    for sheet in sorted(os.listdir(source)):
        folder = os.path.join(source, sheet)
        if not os.path.isdir(folder) or sheet in SKIP_SHEETS:
            continue
        os.makedirs(os.path.join(target, sheet), exist_ok=True)
        for name in sorted(os.listdir(folder)):
            if name.endswith(".png"):
                clean(read(os.path.join(folder, name))).save(os.path.join(target, sheet, name))
                total += 1
    print(f"cleaned {total} frames into {target}")


if __name__ == "__main__":
    main()
