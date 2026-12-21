# Reviewer desk shell v2: sidebar for owners, slim bar for everyone else

> **Look superseded 14 Dec 2026 by `staff-monochrome.md`** (black and white, Orchard-style radius, hairlines and status shapes). The nav model, roles, rail behaviour, keyboard and accessibility rules in this brief still stand.
>
> **Look superseded again 20 Dec 2026 by `reviewer-orchard-layout.md`** (Orchard UI layout in LOADOUT's colours; the owner's rail is now a floating sheet). The behaviour decisions still stand.

**Status:** owner approved 6 Dec 2026 (build everything in the shell audit). Scope: the frame of the reviewer site only (`app/(reviewer)/reviewer/layout.tsx`, `reviewer-dash/app/_ui/{nav.ts,TopNav.tsx,Sidebar*}`). Binds to `reviewer-pixl-port.md`: Pixl layout, quiet look, the `hc-*` tokens in `reviewer-dash/app/_ui/admin.css`. It does NOT use the paper look or `--pf-*` tokens, and it adds no new identity, colour or font.

## Design read

Reading this as: staff dashboard frame for a few dozen staff, owner-heavy (21 destinations) and reviewer-light (1 to 4), keeping Pixl's quiet utilitarian language. Dials: variance 2, motion 2, density 6. Register: product. Differentiation anchor: none on purpose; the desk must stay recognisably Pixl's and get out of the way. The one idea is that the rail gives up width (never height) and gives it back while a ship is open.

## Roles and what they get

| Role | Frame |
| --- | --- |
| Owner | Top bar + left rail (all groups) |
| Reviewer, final reviewer, one-queue reviewer, integrity reviewer, helper, fulfiller, combinations | Top bar with their 1 to 4 links; no rail |

One model (`nav.ts` `buildNav`) drives both. `layout` is `"sidebar"` only for an owner. Palette and `g` shortcuts read the same model.

## The nav model (gates unchanged)

Each page keeps its own `requirePage()`. The nav only decides what is worth showing, and every entry below uses the gate its page already has.

Primary (top of the rail, or the bar). Same expressions as before; the owner gets Tickets and Fulfillment here instead of under "Queues":

- Overview: owner. My stats: not owner and reviewer. Review: owner or reviewer. Integrity reviews: not (owner or reviewer) and integrity. Projects: owner or reviewer. Tickets: owner or helper. Fulfillment: owner or fulfiller.

Rail groups (owner only):

- People: Builders, Reviewers, Fulfillers (`/fulfillment?status=fulfillers`, the owner's tab), Team & roles.
- Moderation: Reports, Violations, Bans, Notify.
- Shop and content: Shop, Item details, Events, Show & Tell, Community goals, Referrals, Ideas, Forms, News (new).
- Programme: Operations (new), Budget.
- Review settings: Review macros, Pay and perks, Erasure, Age exceptions (all new).

Not linked, on purpose: `/superadmin` (bootstrap secret). `/stats` is not linked either: the proxy sends `/stats` to `/review/stats` (`MOVED` in `lib/reviewer/host.ts`), so a link would only open the Review tab.

Palette and shortcuts: every item above is searchable; the `g` chords are unchanged.

## Active link

`activeNavHref(pathname, nav, search?)`: normalises with `publicPath()` (so `/reviewer/x` and `/x` agree), ignores query on matching, picks the longest path, and lets a query href (Fulfillers) win only when its query params are present. A group header shows an active dot when a child is active, also when collapsed. Links carry `aria-current="page"`.

## Layout

Top bar: one row, never wraps above 760 px, 57 px with its border (the sticky offsets 57, 72 and 80 px elsewhere keep working). At 760 px and below the controls grow to 44 px and the bar may take two or three rows, as before. Left to right: rail toggle (owner), wordmark, bar links (not owner), search (grows), then View as, Sample data, theme, Settings, Sign out. At under 1024 px the bar links of a non-owner collapse into the existing Menu; a one-link role has no Menu below 1024 px, the link stays.

Rail (owner), `<aside>` under the bar, sticky, own scroll, height `100dvh - 57px`:

- Expanded 240 px: icon + label + count; group headings are disclosure buttons.
- Icons 56 px: icons only with `title` + visible tooltip text via `aria-label`; group headings become a thin rule; group children show as icons in a run.
- Remembered in `localStorage` (`loadout-reviewer-rail`: `expanded` | `icons`), every access in try/catch; with no storage it renders expanded and still works. Group open state is remembered too (`loadout-reviewer-rail-groups`); the group holding the active page is always open; default: People, Moderation, Shop and content, Programme, Review settings closed except the active one.
- On a single review (`/review/<ship>`, not a tab or a settings page): the rail is docked as icons at 1280 px and wider, and not docked below 1280 px, so the verdict panel keeps its 460 px. The toggle then opens the expanded rail as an overlay over the page (scrim, no layout shift). The remembered choice is not touched by visiting a ship.
- Under 1024 px: no dock; the toggle opens the rail as a left drawer (min(300px, 86vw)) with a scrim.
- Drawer / overlay: a native modal `<dialog>` (`showModal()`): the page behind is inert, Escape closes, focus returns to the toggle. Tab on the last control wraps to the first and Shift+Tab on the first to the last, because Tab can otherwise leave a modal for the browser's own controls. It closes on route change, on a click on a link inside it, and on a scrim click.

Width budget on a ship at 1366 px: 1366 - 56 (icons rail) - 48 (page padding) - ~15 (scrollbar gutter) = 1247; minus 460 panel and 24 gap = about 763 px for evidence. At 1280: about 677. Below 1280 on a ship: no rail, same as before.

## States

- Loading: the shell is server-rendered with the counts; nothing to load. The server cannot read localStorage, so the first paint is wide and a stored `icons` choice is applied right after hydration; a person who chose icons sees the wide rail for a moment on load. Width changes are not animated until then.
- Empty group: a group with no visible items is not rendered (existing rule).
- Counts: Review keeps its count and label (existing). A collapsed group sums its children's counts; the label text is read out.
- No storage / blocked storage: works, default expanded, choices last for the page view.
- Error in counts: unchanged (counts are best effort).
- Signed out or no role: layout 404s before any of this renders (unchanged).

## Accessibility

- First focusable element is a skip link to `#main` (`<main id="main" tabIndex={-1}>`).
- Rail: `<nav aria-label="Reviewer site">`; slim bar: `<nav aria-label="Reviewer site">`; the header is a `banner`, main is `main`.
- Groups: `<button aria-expanded aria-controls>`; links keep natural tab order; Arrow Up/Down, Home, End move between visible rail links; Left/Right collapse/expand a focused group heading.
- Targets at least 40 px high (44 px under 760 px, existing rule); focus ring is the browser default restored by `reviewer-root.css` (`outline: revert`) and is 2 px offset on the rail.
- Active state is not colour only: `aria-current="page"` plus the accent fill plus a 3 px bar at the row edge.
- Reduced motion: width transition is dropped (`reviewer-root.css` already zeroes durations).
- Contrast: reuses `--text`, `--secondary`, `--muted`, `--primary` on `--surface`/`--background`, which the desk already passes; the muted colour is used only for non-essential icons, link text uses `--secondary`.
- Count badges keep their `sr-only` sentence.
- Rail toggle: `aria-expanded`, `aria-controls="rv-rail"`, label "Collapse menu" / "Expand menu" / "Open menu".

## Responsive

- Desktop 1280+: rail docked (expanded or icons), top bar one row.
- 1024 to 1279: rail docked unless a ship is open (then drawer).
- Under 1024: drawer; the top bar is: toggle, wordmark, search icon-only trigger area shrinks, Sign out stays visible. The right cluster may drop the first name and "Sample data" text (icons only).
- 390 px: no horizontal page scroll.

## Cleanup (dead code, proven by grep)

`app/_components/reviewer/ReviewerNav.tsx`, the `ReviewerShell` function, the second `CommandPalette.tsx`, `lib/reviewer/{nav,palette}.ts` and tests, `reviewer.css`, `reviewer-layout.css`, `reviewer-theme.css`, `reviewer-fonts.ts` (if unused), and `roleGuide`/`markerEffects`/`openedBy` in `people.ts` (read nowhere but their test; they describe pages that do not exist). `ReviewerNotice` moves to its own file styled with `hc-*` classes.

## Acceptance

1. Role matrix test: for every level in `lib/reviewer/route-matrix.test.ts`'s `everyLevel()` plus every flag combination, the visible link set equals the expected set, and every link is openable by that role (`mayOpen`).
2. `activeNavHref` test for `/reviewer/x` and `/x`, nested links, query href.
3. No role gains a link it cannot open. A person with no role still gets a 404 from the layout.
4. Screens at 1440, 1024, 390 for the owner and one bar role; a ship at 1366 keeps a 460 px panel.
5. `bun run design-debt` does not rise.

## Build handoff

Implement exactly this spec; theme with the existing `hc-*` tokens; do not redesign the page content, the review tabs or the palette.
