# The three Ledger row sprites: a pickaxe (earned), a torn receipt (spent) and an hourglass (pending).
# Drawn at 16 by 16 in the two colours of the other icon sprites and saved at twice the size.
# Run by hand after an edit (needs Pillow): python assets/editable/icons/build-ledger-sprites.py
from pathlib import Path

from PIL import Image

INK, GOLD = (14, 18, 21, 255), (253, 207, 3, 255)
OUT = Path(__file__).resolve().parents[3] / "apps" / "landing" / "public" / "loadout" / "sprites"

# "#" is ink, "o" is gold, "." is transparent.
SPRITES = {
    "ledger-earned": """
................
...########.....
..#oooooooo##...
..##ooooooooo#..
....######oooo#.
.........##ooo#.
........#oo#oo#.
.......#oo##oo#.
......#oo#.#oo#.
.....#oo#..#oo#.
....#oo#...#oo#.
...#oo#.....#o#.
..#oo#.......##.
.#oo#...........
.###............
................
""",
    "ledger-spent": """
..############..
..#oooooooooo##.
..#o########o##.
..#oooooooooo##.
..#o######ooo##.
..#oooooooooo##.
..#o########o##.
..#oooooooooo##.
..#oooooooooo##.
..#oooooo###o##.
..#oooooooooo##.
..#oooooooooo##.
..#o##o##o##o##.
..##..##..##..#.
................
................
""",
    "ledger-pending": """
..############..
..#oooooooooo#..
..############..
...#o......o#...
...#oooooooo#...
...##oooooo##...
....##oooo##....
.....##oo##.....
.....##oo##.....
....##.oo.##....
...##......##...
...#o..oo..o#...
...#o.oooo.o#...
..############..
..#oooooooooo#..
..############..
""",
}

for name, art in SPRITES.items():
    rows = art.split()
    assert len(rows) == 16 and all(len(row) == 16 for row in rows), name
    image = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
    for y, row in enumerate(rows):
        for x, cell in enumerate(row):
            if cell != ".":
                image.putpixel((x, y), INK if cell == "#" else GOLD)
    image.resize((32, 32), Image.NEAREST).save(OUT / f"{name}.png", optimize=True)
