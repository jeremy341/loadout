# Projects area: zine page structure

Owner request, 3 December 2026. The cut paper sheets are in place. This pass changes structure and layout in the participant Projects area and borrows more from the sponsor zine: heavy headings, big Jersey figures, numbered steps, a ticked list and pixel icons. It binds to `DESIGN.md`, `boxed-paper-ui.md` and the shared classes in `styles/platform/zine.css`.

Scope: projects list, project page and its tabs, public project view and comments, track page, new-project wizard, ship page, journal writer. No new features, routes or data. Every existing action, status, heading level, accessible name and test id stays.

Design read: a working participant tool, laid out like the sponsor zine. Hierarchy first, ornament second. Motion unchanged (none added).

## Layout by page

**Projects list.** Title, invitations, then a row of three or four stock sheets with one Jersey figure each, counted from the builder's own projects by status (not shipped yet, waiting for review, approved, changes requested when there are any; rejected and banned projects are not counted). No hours figure, no search and no status line (owner, 3 December 2026). A card reads top to bottom: cover, title on up to two lines, status and track, description, then hours as a Jersey figure with the arrow.

**Project page.**
1. Title sheet: large title, meta line, the one primary action with the Ship text link, the Next step block, the description. The cover and its upload control sit in the right column from 900px, so the header has no empty half.
2. Project stats: one sheet, big figures in a row.
3. Two columns from 1100px, in reading order. Left: numbered progress steps, then Ship requirements and Collaborators on one sheet. Right: Track level figures, then Project links.
4. Project sections: heading and text tabs on the page itself, not on a sheet of their own.

**Tabs.** Journal: entries (with the timeline as a subsection) beside the activity grid; no sheet inside a sheet except the entry rows' flat tint. Ship: submission sheet, then hardware sheets side by side; the in-tab button is secondary while the page has a primary, and the title sheet's button turns plain while the open tab has its own (Settings). Toolbelt: tool access sheet, then Expedition on its own sheet, then builders using the project. Settings: the form in the left column; collaborators, profile pin and the danger zone in the right.

**Track page.** Large title. Level and discount as Jersey figures on the level sheet, cells and coupon list unchanged. Two docs links carry a pixel icon.

**Public project view.** Title sheet with cover at the right, facts as big figures, Links and Toolbelt side by side, then journal and comments.

**Wizard.** Step names get square ink number badges. The question and its fields sit on one sheet.

**Ship page.** Large title. Sheet headings carry step numbers. The checklist is an alternating-fill list: pixel tick when done, empty square when not, dashed when waiting, with the Done, Blocked or Waiting word kept.

**Journal writer.** Large title. Guidelines with a pixel icon. No rules between form sections; spacing separates them.

## States and responsive behaviour

Empty, filtered, paged, locked, submitted, needs changes, approved, hardware and no-track states keep their text. Narrower screens, and the 150% and 200% reading sizes, put every two-column area in one column in DOM order (below 900px for the title sheets, below 1100px for the overview and tab columns). At 320px and at 200% reading size nothing scrolls sideways.

## Accessibility

DOM order equals visual order. Icons are decorative (`alt=""`). Step state is never colour alone: done shows a tick, current is filled and underlined, changes and rejected keep their marks and screen-reader text. Strong contrast and forced colours keep solid edges on sheets.

## Acceptance

Existing browser specs keep their selectors. Typecheck, lint, design-debt (no rise), component and platform unit tests pass. Both themes checked at 1440, 390 and 320px.
