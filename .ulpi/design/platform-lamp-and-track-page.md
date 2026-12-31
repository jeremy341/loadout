# Brief: platform lamp, darker edges and the track page

Status: implementing (owner, 30 Dec 2026). Binds to [DESIGN.md](DESIGN.md) and the design system.

## Design read

A working page for young builders: their standing in one track and what the next levels change, in the paper and pixel style the platform already has. Mode: operate. Few words, large figures, one thing to play with.

## 1. Lamp and edges (every platform frame)

- Dark theme: the page ground is a step deeper and a fixed shade darkens the edges. Both sit behind the sheets, so no text on a sheet gets dimmer.
- Light theme: a faint edge only.
- A warm light of 300px radius follows a fine pointer and replaces the fixed gold glow while it shows. It multiplies what is under it (color-dodge), so text contrast does not drop. The page grid brightens within 200px.
- No light for: touch or coarse pointers, reduced motion (system or the Reduce motion setting), either contrast setting, forced colours, print, the light theme. The bright grid also follows Hide background grid.
- Owner exception to "nothing decorative moves".

## 2. Track page (`/dashboard/tracks/[track]`)

Old page: a mostly empty sheet, the coupon stated six times, "off Tools prizes" with no prizes. A first redesign added a shelf of priced prizes and two Docs links; the owner removed both (30 Dec 2026) and asked for a better layout with the track's requisitions.

Order:

1. Back link and the four-track switcher.
2. Header: track name and the kinds of work that count.
3. The level sheet: the builder's standing (level and XP, discount, hours to the next level with its bar), then twenty selectable cells. Levels that earn a requisition carry a small ticket mark. A tag under the picked cell gives that level's hours and discount.
4. Field Requisitions for this track: the rule in one line with a Draft tag, then one strip of six tickets (LV.5, 8, 11, 15, 18, 20). A ticket is ready, used, or says how many hours to go or at how many hours it is earned; the next one has a bar with waiting hours hatched.

This layout was first built with six matching cards, a large percentage and a sentence under the cells; the owner said it felt AI-made (30 Dec 2026). The pieces that replaced them are ones the platform already has:

- The discount is a tilted rubber stamp. Before the first level it is a plain dashed box: nothing has been stamped.
- The level line is the sidebar's torn tag, pointing at its cell.
- The tickets are one perforated sheet, not six cards. A ready one is a link to the Shop. Only the first ready one is a crooked dotted tag stuck over the sheet; later ones stay plain, so six ready tickets are not six matching tags. A used one carries a stamp.
- No counters for ready, used and to earn: the strip shows it.

No prize shelf, no Docs links, no projects list, no new art. A requisition is called that everywhere on the page, not "coupon".

Spent requisitions are recorded by track, not by level, so the earliest tickets are the ones shown as used.

## Interaction

- The selected level starts at the next level (LV.20 at the top). A click, tap or arrow key changes it and the tag follows. The selected cell lifts 4px over 150ms, without movement under reduced motion. Of the tickets, only a ready one is interactive.
- The cell row is one tab stop (arrows, Home, End). Each cell is a button with `aria-pressed`, and its name gives hours, state and requisition. The tag is a polite live region.
- A ready ticket reads "LV.n Spend it" and opens the Shop filtered to the track. On hover it straightens and lifts, without movement under reduced motion.

## States

- LV.0 (none ready, six to earn), mid level with pending hours (hatch in the next cell, the level bar and the next ticket), ready and used tickets, LV.20 (MAX, no next step).

## Responsive

1440: standing in one row, cells in one row, six tickets. Below 900px: the level bar takes its own row and tickets are three across, perforated between rows. Below 700px: cells make two rows of ten, each at least 28 by 36px, and the tag sits at the start without its pointer. Below 560px: tickets are two across.

## Acceptance

- No sideways scroll at 280px; no overlapping labels at 1440, 1024, 390 and 320.
- Ready counts come from the same spent-requisition read as the Shop.
- `design-debt` does not rise.
