# Participant UI leftovers (10 Dec 2026)

Status: working brief, not reviewed by the owner. Five open defects on the participant platform, closed one by one. No new feature, no new state, no copy change beyond what a fix needs. Locked identity: [`DESIGN.md`](DESIGN.md) and [the design system](../../docs/design/system/design-system.md). Out of scope: the new-project screen (NewProjectWizard, wizard*.css) and the reviewer desk.

Design read: a repair pass. The bet is that every fix lands in the one place that causes the defect (the font, the data, a shared rule), so the participant style (wavy pf-paper boxes, Pixelify Sans headlines, IBM Plex Mono 15px body, Jersey 10 figures) stays exactly as it is. Counterfactual test: a generic pass would add per-page overrides; here per-page overrides are removed where the cause can be fixed once.

Each item is reproduced first. An item that does not reproduce is recorded as such and left unchanged.

## 1. "fi" in the pixel face reads as "A"

- Cause: Pixelify Sans has standard ligatures (`liga`) for fi, fl, ff, ffi and ffl. Their glyphs join the letters into shapes that do not read; "fi" looks like a capital A. Browsers apply `liga` by default. The platform hid it with a `liga 0` rule on `.pf` and five per-component rules, but the joined glyph still showed outside `.pf` (homepage, Docs, 404 page) and in places the rule did not reach: at reading size 200 the Expeditions card "Profile before you optimise" read "ProAle before you optimise".
- Fix: the font patch script (`assets/editable/fonts/patch-pixelify-c.py`) empties those five ligature rules, so the font never joins f with i, l or f. The ligature glyphs stay in the file unused. The six CSS workarounds are removed: they have nothing left to do.
- Unchanged: advance widths, every glyph shape, the fractions (`frac`) and the discretionary s_t (`dlig`, off by default).
- Acceptance: in the font the browser loads, "fi", "fl" and "ff" are as wide as their two letters at weights 400 and 700 (browser test; the joined glyph was 73% of that width, so the test fails on the stock font). `--check` passes.

## 2. "Approved hours 0 H" beside "Credited 2 approved hours"

- Cause (as reported on 9 Dec): display. `projectHours()` was a stub that returned zero for every project, while the ship page read `Project.approvedMinutes`. The data was right.
- On this branch the stub is already replaced (commit "Show each project's approved hours as depth"): both pages read `Project.approvedMinutes`, and `progress.test.ts` asserts `projectHours({ approvedMinutes: 3480 })` is 58 H. Run against the stub, that test fails; against the current code it passes.
- Result: does not reproduce. In the browser an approved project holding 120 minutes reads "Approved hours 2 H" on its page and "Credited 2 approved hours." on its ship page. Nothing changed for this item.
- Left as is: the project page rounds to hundredths (100 minutes is 1.67 H) and the ship page to tenths (1.7), so a value that is not a whole tenth of an hour shows differently on the two pages.

## 3. Settings, API tab at 320px

- Reproduced at 320 wide: each scope row ("Projects Your projects and their status.") ran the scope's name and its meaning together as one label beside the checkbox. At reading size 200 the label wrapped into a narrow column two or three words wide, with the checkbox floating at its middle.
- Fix: the scope's name is the checkbox label and its meaning is the checkbox hint (the shared Choice hint, read with the checkbox through aria-describedby), on its own line under the name. On phones the sheets' side padding drops from 20px to 16px, and at reading sizes 150 and 200 the hint runs the full width instead of an indented column (the Privacy panel's rule). Targets stay 44px.

## 4. Expeditions: search hint clipped at large reading size

- Reproduced: the hint was the input's placeholder, "A name, a skill or a step". At reading size 200 it needs 506px; the box is 365px at 1440 wide and at most 358px on a phone, so no layout can show it whole.
- Fix: FindLine takes an optional `hint`, shown as muted text on its own line under the box and read with it (aria-describedby). Expeditions uses it ("Search by a name, a skill or a step.") instead of the placeholder, and the 370px rule that existed only to fit the placeholder is gone. When a hint is present, the other controls on the line align to the box. Search behaviour is unchanged.

## 5. Order page: item names break mid-word at 320px, reading size 200%

- Reproduced on `/dashboard/orders/lo-1057` at 320 wide, reading size 200: Qty and Price do not wrap, so the Item column shrank to about 60px and "Hot-swap mechanical keyboard" broke every three or four letters. Fine at reading size 100.
- Fix: on phones (560px and below) at reading sizes 150 and 200, each row stacks: the name takes the full width, then "Qty 1" on the left and the price on the right. The header row is hidden visually but stays for screen readers, and the cells stay table cells, so each value is still read with its column. The "Qty" word is drawn by CSS with empty alternative text, so it is not read twice.

## States and checks

Light and dark, forced colours, stronger contrast, reduced motion (no motion is added), reading size 100 and 200, 320 and 375 wide, no sideways scroll. Before and after screenshots: `internal/reports/mine-theme-2026-12-09/build/leftovers/`.

## Skills

Loaded: `frontend-design-ui-ux` (this brief), `frontend-design`, `design-taste-frontend`, `emilkowal-animations`, `svg-design`, `pixel-art-sprites`, `pixel-art-animator`. The ligature fix is glyph work in the pixel face (pixel-art guidance: shapes must read at display size). No motion, SVG or sprite is added, so the animation, SVG and sprite-animation skills had nothing to act on.
