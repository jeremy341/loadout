# The mine rail sprites: an ore cart (empty and carrying a parcel), the parcel, a closed-line barrier, and the three track
# pieces they stand on. Drawn in the five house colours and saved at twice the size, like the other icon sprites.
# Run by hand after an edit (needs Pillow): python assets/editable/icons/build-rail-sprites.py
from pathlib import Path

from PIL import Image

# "." is transparent. These five are the whole house palette (docs/design/asset-catalog.md).
PALETTE = {
    "#": (14, 18, 21, 255),  # ink
    "P": (34, 42, 48, 255),  # plate
    "o": (253, 207, 3, 255),  # yellow
    "d": (201, 146, 5, 255),  # darker yellow
    "l": (255, 240, 138, 255),  # light yellow
}
OUT = Path(__file__).resolve().parents[3] / "apps" / "landing" / "public" / "loadout" / "sprites"

# The cart is a side view. The front view with a heap of ore is the parts grant (equipment-box.png); keep them apart.
CART_BODY = """
################
#llllllllllllll#
################
.#looooooooood#.
.#looooooooood#.
..#looooooood#..
..############..
.#ooo#....#ooo#.
.#oPo######oPo#.
.#ooo#....#ooo#.
..###......###..
"""

SPRITES = {
    "ore-cart": "\n".join(["." * 16] * 5) + CART_BODY,
    "ore-cart-loaded": """
...##########...
...#lllddlll#...
...#oooddooo#...
...#oooddllo#...
...#oooooooo#...
""" + CART_BODY,
    "parcel": "\n".join(["." * 16] * 6) + """
..############..
..#llllddllll#..
..#llllddllll#..
..############..
..#ooooddoooo#..
..#ooooddoooo#..
..#oooooooooo#..
..#oooooolllo#..
..#dddddddddd#..
..############..
""",
    "barrier": "\n".join(["." * 16] * 4) + """
################
#oo###ooo###ooo#
#o###ooo###ooo##
####ooo###ooo###
###ooo###ooo####
################
..#d#......#d#..
..#d#......#d#..
..#d#......#d#..
..#d#......#d#..
..#d#......#d#..
..###......###..
""",
    # One length of laid track: the rail over its sleeper. Repeats sideways.
    "rail-laid": """
########
oooooooo
########
.#dd#...
.####...
""",
    # The same track not yet travelled: dark steel instead of gold, so the line never looks broken off.
    "rail-ahead": """
########
PPPPPPPP
########
.#dd#...
.####...
""",
    # Track not yet travelled, for a dark page ground where the steel piece above has no contrast (the new-project room): the
    # rail in the darker yellow, its sleepers in plate. Still clearly duller than laid track, in colour and in greyscale.
    "rail-ahead-dim": """
########
dddddddd
########
.#PP#...
.####...
""",
    # The buffer at the end of the line.
    "rail-end": """
####
#oo#
####
#dd#
#dd#
#dd#
#dd#
#dd#
#dd#
####
""",
}

for name, art in SPRITES.items():
    rows = art.split()
    width, height = len(rows[0]), len(rows)
    assert all(len(row) == width for row in rows), (name, [len(row) for row in rows])
    image = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    for y, row in enumerate(rows):
        for x, cell in enumerate(row):
            if cell != ".":
                image.putpixel((x, y), PALETTE[cell])
    image.resize((width * 2, height * 2), Image.NEAREST).save(OUT / f"{name}.png", optimize=True)
