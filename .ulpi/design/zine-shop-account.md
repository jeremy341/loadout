# Shop and account pages as zine spreads

Owner request, 3 December 2026. The hand-cut sheets are in place ([boxed paper](boxed-paper-ui.md)). This change reworks the structure of the Shop and account pages so they read like the sponsor zine: stat sheets with big figures, pixel headings, numbered steps, zebra rows, pixel icons and cut-out product stickers. No new features, routes, data or copy meaning. The identity is the locked one: the zine primitives in `styles/platform/zine.css` on the paper sheets.

## Pages

| Page | Structure |
| --- | --- |
| Ledger | Four stat sheets (spend, pending, earned, spent). One entries sheet; from 1359px each day has its date in a left rail; rows read as columns (what, when, project, amount) with alternating fills. |
| Profile | Identity sheet with the picture as a sticker and the Ore balance as a figure at the side. Overview shows one sheet per track with its pixel icon and level figure, then the projects. |
| Orders | Each order sheet: number as its heading, facts, then the product photo and numbered steps side by side from 1024px. Order page: stat sheets, a numbered progress sheet, a zebra table of lines. Wishlist: two cards across from 1024px. |
| Shop | Level discounts as four stat sheets with track icons. Item page: the photo is the one die-cut sticker and sits on the page; the price column keeps its place and stays in view. Grids and tables keep flat photos ([theme](../../docs/design/system/ui-theme.md)). |
| Settings, notifications, referrals | Use the page width: account facts beside their notes, privacy tasks side by side with deletion below, API keys beside the form, the notification list beside the switches, referral steps as numbered cards with the link and the list below. |
| Expeditions | Cards open with the track icon. The page is a header sheet, then steps with the terms beside them from 1100px. |

## States and behaviour

Empty, error, saved, loading, locked, cancelled and paged states keep their words and controls. Heading levels, accessible names and `data-testid` values do not change. Reading order in the markup stays; a figure may sit above its label visually. One primary button per screen. Nothing new animates.

## Responsive

One column on phones. Stat sheets go two across where each has room, otherwise one. Because the sidebar narrows the column, two-column layouts start later than the viewport suggests: orders, wishlist, referrals and the item page at 1024px; profile balance, settings, notifications and expedition terms at 1100px; the ledger's single balance row and the five referral steps at 1359px. No sideways scroll at 320px, including at the largest reading size: figures wrap before they overflow.

## Accessibility

Contrast comes from the paper tokens. Track colour is only on icons and bars, never the only signal. Stickers, icons and tilts are decorative; strong contrast and forced colours drop the sticker rim and shadow.

## Acceptance

Typecheck, lint, unit tests and design-debt (counts do not rise) pass. Both themes at 1440, 390 and 320px show no horizontal overflow. Existing browser specs keep their selectors.
