# Workbench stages P0b and P0c: quiet navigation and the Display button

Date: 22 Nov 2026. Binds to `.ulpi/design/DESIGN.md` and `docs/design/system/design-system.md` (updated in the same change). Owner decisions applied: D1 (the locked system may change, docs updated with the code), D4 (six-link list, notifications as a bell with a count), D5 (Explore links to idea browsing).

Skills loaded for this stage: `frontend-design-ui-ux`, `frontend-design`, `design-taste-frontend`, `emilkowal-animations`. `svg-design`, `pixel-art-sprites` and `Pixel Art Animator` were not used (the only new glyph is a 16px crisp-edge bell that follows the existing account icon; no sprite or animation work).

Design read: a quiet field-manual workbench. The sidebar stops shouting; the work area gets the width the accessibility rail used to take. Nothing is removed, only moved.

## User flows

1. Builder lands on Projects. Sidebar shows six sentence-case links. One is current.
2. Builder wants Shop things. Shop opens with a tab row: Items, Expeditions, Orders. Wishlist stays a tab inside Orders. The sidebar keeps Shop current on all three.
3. Builder wants builders or ideas. Explore shows Builders and Ideas. Ideas keeps Explore current. Community keeps its own Ideas page (program and platform ideas, different data), so nothing is redirected.
4. Builder wants balance, notifications, profile, settings, referrals, orders. Ore chip goes to the Ledger. The bell goes to Notifications and shows the unread count. The account menu lists Profile, Ledger, Notifications, Orders, Referrals, Settings.
5. Builder wants display settings. Display button in the top bar (from 640px), or the first button in the drawer foot below that. Enter or click opens the existing dialog. Escape or Close returns focus to the button (to Menu when it was opened from the drawer).

## States

- Bell: no count when zero, count (99+ capped) when unread; a failed read keeps the last number; the accessible name includes the count.
- Display: disabled only if no provider exists above it (never in the app).
- Drawer: unchanged (scrim, inert page, focus trap, Escape, 180ms slide, none under reduced motion).
- Focus pages and plain pages (wizard, not connected, sign-in prompt): Display sits in their own header row; sign-in has none, as before.
- Tab rows: current tab has `aria-current="page"`; rows are plain links and work without script.

## Responsive

- 900px and up: sidebar 248px, strip over the page at the right: Display, Ore, bell, Account.
- 600 to 899px: drawer; strip holds Menu, Display, Ore, bell, Account.
- Under 640px: strip holds Menu, Ore, bell, Account (tighter padding under 480px); Display is in the drawer foot. At 320px nothing overflows.

## Accessibility

- Every control 44px minimum (52px with Larger controls). Links keep `aria-current`. Skip link is the first Tab stop (no fixed tab precedes it any more). Forced-colors: current link, current tab and current bell use `Highlight`.
- Display is a real `<button aria-haspopup="dialog">` with a visible text label ("Display"), so name and label match. The dialog is the same native `<dialog>`; focus returns to the opener.
- One active signal per list: sidebar link uses weight plus a 2px indicator, tabs use weight plus a 2px underline; hover is background only.
- Manual screen-reader pass is still required before release (plan P0c); it was not done in this change.

## Acceptance criteria

1. The sidebar has exactly eight links, no headings, 248px wide, no reserved rail on any participant page.
2. Every Appendix A fixed address is within two interactions of Projects (unit test over the nav model, browser test that clicks each path).
3. `/dashboard/expeditions` still redirects permanently; no route renamed.
4. Display opens and closes the dialog by keyboard with focus return, at 1440, 700, 390 and on the wizard; every setting still saves and survives a reload.
5. The fixed tab is unchanged on the homepage, the public Docs and the visitor Review Queue.
6. axe is clean on the shell at the checked widths in both themes; no horizontal scroll at 320.

## Not covered

Type roles and the new UI font (later stage), ambient koi and backdrop files (other stage), the manual screen-reader pass.

Revision, 29 Nov 2026: the sidebar is 248px wide and has eight links (Expeditions and Orders are links of their own again, so there is no Shop tab row).
