# Participant platform: shell, controls and states

**Status:** record of the signed-in participant shell as it is built on this base, written from the code on 15 Dec 2026. It replaces the shell, controls and state briefs of Nov and Dec 2026 (removed; see git history). Where a dated brief and the code disagree, the code wins and the disagreement is noted. Items the owner has not settled are marked **[owner: confirm]**. The tokens and the public-surface rules stay with [DESIGN.md](DESIGN.md) and the design system (`docs/design/system/design-system.md`, `ui-theme.md`).

**Surface:** the signed-in participant area under `apps/landing/app/(platform)/dashboard/`, its shell in `apps/landing/components/shell/`, and the platform components in `apps/landing/app/_components/platform/`. Not the homepage (see [homepage.md](homepage.md)), not the reviewer desk (a separate site on its own host, `lib/reviewer/host.ts`), and not the public Docs.

**Pages that have their own record:** [focus-and-sign-in.md](focus-and-sign-in.md) (focus frame, sign-in), [projects.md](projects.md), [explore.md](explore.md), [shop-and-money.md](shop-and-money.md), [community.md](community.md), [profile-and-toolbelt.md](profile-and-toolbelt.md).

**Guards:** `e2e/redesign-shell.spec.ts`, `e2e/platform-nav.spec.ts`, `e2e/platform.spec.ts`, `e2e/core-box.spec.ts`, `e2e/not-found.spec.ts`, `e2e/form-page.spec.ts`, `e2e/display-preferences.spec.ts`, `e2e/accessibility.spec.ts` (axe), `lib/platform/nav.test.ts`, and `bun run design-debt`.

## Design read

A working surface for builders, on a laptop or a phone. It keeps LOADOUT's field-manual look: graphite and stone, pixel headings, IBM Plex Mono body, square corners, 1px outlines, a hard offset edge, no blur and no glow. Structure carries the hierarchy: one rail, one modal, plates and paper sheets for content. Empty states are the normal first screen, so they read as the designed state, not a broken one.

## Shell layout

Changed 28 Dec 2026 on the owner's choice of the grouped rail and the drawn phone screen ([platform-plates.md](platform-plates.md)). It replaces the owner's 5 December decision to keep the sidebar as it was.

- **Rail** (900px and up, `PlatformSidebar.tsx`). A see-through sheet with the torn paper edge, 8px in from the window inside a 232px column, with dashed rules and a screen of dots 16px apart that fades out toward the left and right edges (`components/brand/SideDots.tsx`). Dots near a mouse pointer lean away, grow and brighten, then settle; frames are drawn only while they move, and reduced motion keeps them still. Hide extra markings, strong contrast and forced colours drop the dots (29 Dec 2026, owner). The wordmark, three labelled groups of links, the core box (below), then a foot on the links' edges: the Ore balance on its own line, then in one row the account (a 32px picture with the handle) and the theme switch as a 44px icon button without a box, on one centre line. The account button fills the left cell (its menu opens beside the rail, inside the window); the Ore line links to the Ledger. The head and foot stay put; the links scroll between them if the window is too short. There is no top bar.
- **Phone bars** (under 900px). A slim top bar: wordmark, Ore. A fixed bottom bar (`PlatformTabBar.tsx`): Projects, Explore, Shop, Community, More. The page keeps the bar's height free at its end, and scroll padding keeps the focused control clear of both bars. More is filled on a page only the sheet leads to.
- **More sheet** (under 900px). The rail's element, opened from the bottom with a scrim. It holds the links the bottom bar does not have, the core box, the account links, Sign out and the theme switch. It closes on Close, a press on the scrim, Escape, or following a link. While it is open the page and both bars are inert, Tab stays inside, and focus goes back to More on close. If the window grows past 900px while it is open, it closes.
- **Docs** use the same rail and bars; the guide list takes the place of the groups.
- **Focus frame** (`FocusFrame.tsx`). A focused task page (the project wizard, the ship page, the form page, sign-in) has no sidebar and no top bar: the LOADOUT grid, the film grain, one centred column, and a Display button in a short row above it. See [focus-and-sign-in.md](focus-and-sign-in.md).

### Navigation items

`apps/landing/lib/platform/nav.ts` is the single source. Eight links in three groups (`SIDEBAR_GROUPS`), the same for everyone: Build (Projects, Expeditions, Docs), Crew (Explore, Community), Kit (Shop, Orders, Custom Orders). `PHONE_LINKS` names the four in the bottom bar.

| Link | Address | Owns |
| --- | --- | --- |
| Projects | `/dashboard/projects` | `/dashboard/projects`, `/dashboard/tracks` |
| Explore | `/dashboard/explore` | `/dashboard/explore`, `/dashboard/builders`, `/dashboard/ideas` |
| Community | `/dashboard/community` | every page under it |
| Shop | `/dashboard/shop` | `/dashboard/shop` |
| Expeditions | `/dashboard/shop/expeditions` | itself |
| Orders | `/dashboard/orders` | itself (Wishlist is a tab inside it) |
| Custom Orders | `/dashboard/custom-orders` | itself |
| Docs | `/docs/start` | the whole public Docs |

- The longest matching address wins. `currentLink(pathname)` returns the current link, or none for pages no link owns.
- The account menu holds the links that are not in the sidebar: Profile, Ledger, Orders, Referrals and Settings (`ACCOUNT_MENU`). The Ore link leads to the Ledger.
- Explore has a tab row (`EXPLORE_TABS`): Builders (the feed and builder pages) and Ideas (the idea board, which keeps its own address).
- `/dashboard` redirects permanently to `/dashboard/projects`. The Overview was removed on 16 Nov 2026 (owner, per the comment in `app/(platform)/dashboard/(shell)/page.tsx`). Its Next up strip and the four track levels now sit at the top of Projects. Earlier briefs that describe a live Overview are superseded.
- The current link carries `aria-current` and one visible signal. In the rail and the More sheet it is a torn paper tag, set 1.6 degrees crooked, with a dot screen on its free side (29 Dec 2026, owner); strong contrast and forced colours keep a plain fill there. Pointing at or focusing another link there previews the tag, faint (29 Dec 2026, owner). In the bottom bar it is an ink fill (light on dark or dark on light, Highlight in forced colours). `PlatformShell` takes an optional `current` address that marks a link in place of the page's own.

### Core box (sidebar)

`CoreBox.tsx` and `core-box.css`. The builder's depth, drawn under the links in the sidebar. One glance, on every page: how deep you are, what you dug through, and what is still waiting. It is a readout, not a dashboard widget.

- **Depth.** The builder's own projects, the sum of approved minutes. 1 M is 1 approved hour. Whole metres, never rounded up.
- **By track.** The same depth grouped by track, in the fixed order Tools, Systems, Compute, Hardware. The track figures add up to the depth. Tracks with no approved time are left out. The order is not time order, and the box does not say it is.
- **Waiting for review.** Hours of journal entries not yet approved, on the builder's own projects in the review pipeline. Drafts and sent-back projects are waiting on the builder, not a reviewer, so they are not counted here. This is not the profile's pending Ore.
- **Rules.** Solid is approved; hatched (`.pf-depth-pending`) is waiting. Track colour is a small fill on the sheet only; names are written in the text colour, and the order carries the mapping. No motion.
- **Fit.** It takes only the space left between the links and the foot. From 900px it never makes the sidebar scroll. As the space shrinks it steps down: track names go first, then the "In review" line, then the core, then the box. In the More sheet it has a fixed height: the figure, the core and one or two rows. It is one link to the profile, at least 44px tall, with a full sentence as its accessible name.
- **Not shown on the Docs**, whose sidebar is the guide list and needs the height.
- **States.** New builder: `0 M`, an empty core, "No approved hours". Waiting only: `0 M`, a hatched core, the waiting line. Normal: figure, core by track, named hours, waiting line when above zero. Very large: the same height, figures grow in width only. Banned or no profile: zeros, as the other progress surfaces show.

## Modals and drawers

- **`PfModal`** (`app/_components/platform/PfModal.tsx`). The one modal of the participant platform, on the native `<dialog>`. It opens with `showModal()` and the browser makes the page inert and traps Tab. Focus goes to the first field, or to a named control; a destructive confirm focuses Cancel. Escape closes. A press on the backdrop closes it unless something was typed. Focus returns to whatever opened it, if that is still on the page. Errors stay in a polite status region inside the body.
  - Anatomy: a 1px outline, the paper fill, a hard offset shadow. Header with a Pixelify title and a 44px close button labelled "Close". The body scrolls; the footer holds the actions, primary on the right.
  - Sizes: confirm 440px, form 560px, wide 600px, each capped at the screen width minus 32px.
  - Variants: a 4px top edge only (default accent, danger, notice). Danger dialogs get hatching.
  - Motion: the panel rises 8px and fades over 180ms; instant under reduced motion. Backdrop `rgba(0, 0, 0, 0.6)`, no blur.
  - Deletes ask the person to type the name back to confirm. The browser confirm box is not used.
- **`Drawer`** (`components/ui/Drawer.tsx`). For a task that should feel native on both sizes: a bottom sheet under 700px and a right panel from 700px. Native `<dialog>`, focus to the first control, returns to the opener, 180ms slide, off under reduced motion.
- The account menu is a disclosure, not an ARIA menu. Its links are ordinary links in Tab order. Escape closes it and returns focus to the button. A press outside or Tab leaving closes it. Following a link closes it.

## Empty, loading and error states

- **`EmptyState`** (`components/ui/EmptyState.tsx`). A paper sheet with a plain sentence, an optional title and one optional action (a link or a button). It says what is missing and what to do next. It is never an apology and never shows a number. An optional sprite is decoration only.
- **`Skeleton`** (`components/ui/Skeleton.tsx`). Placeholder blocks drawn in the track dither, never a spinner. One "Loading" status for screen readers. The shimmer is a stepped fade and stops under reduced motion.
- **Route loading.** `loading.tsx` exists for Projects, Shop and Ideas. Explore has none. **[owner: confirm]** whether Explore needs one, or the current feed is fast enough to skip it.
- **Errors.** A generic message and a retry (reload) for the page; a PfModal error stays in the modal, which stays open. Signed-out visitors and an unavailable database keep what the layouts already show.

## Controls and paper

Control rules, current on this base:

- Filter rows have no enclosing panel or left rule. Muted labels share a wrapping row with their choices.
- A segmented filter has readable 16px pixel labels, no outline per option, and a bold paper fill with a rust lower edge for the current choice. Hover underlines the words. Selection is never colour alone; forced colours keep an underline and the shared focus ring.
- Primary buttons keep the theme accent. Secondary buttons use the paper stock. Danger keeps the error outline. Ghost stays quiet until interaction. Raised variants have a hard lower-right edge that compresses on press.
- Disabled controls stay readable, with a dashed outline and no shadow. Loading keeps the busy announcement and a double outline.
- Hover and press feedback is at most the existing 120ms transform, and is off under reduced motion and paused motion.
- Sheets boil only on hover, with a fine pointer and motion allowed. Only the edge's phase changes. Soft shadow, clipping and position never change. Touch, reduced motion, paused motion, higher contrast and forced colours stay still.
- Targets are 44px at least (52px with Larger controls). The focus ring is the global 2px outline.
- Dialogs keep their native `<dialog>` handling. The dashboard's `.pf-dialog` rules are replaced by `.pf-modal`.
- A find line (`FindLine`) takes an optional `hint`, shown as muted text under the box and read with it. Put the guidance there, not in the placeholder: at reading size 200 a long placeholder cannot fit in any box. The Expeditions find line says "Search by a name, a skill or a step."
- A Settings scope row (API keys) is the scope's name as the checkbox label, with its meaning as the hint on its own line under the name, read through `aria-describedby`. At reading sizes 150 and 200 the hint runs the full width instead of an indented column.
- An approved project carries the homepage footer's rubber stamp on its card and on its own page (`ApprovedStamp.tsx`, 29 Dec 2026, owner). The stamp is decoration; the status is still written. Phone project rows, larger reading sizes and Hide extra markings drop it.

## Page tops and the order of a page

Page-top rules, current on this base:

1. One `h1` (the `PageHeader`) and one lead line of about 90 characters at most. No second heading that repeats the page name.
2. Section tabs, where the page has sections (the `Tabs` component in link mode, `aria-current="page"`). A filter row for what the person narrows by (`SegmentedControl` or a native select). Tabs and filters are different components on purpose, so a reader can tell where they are from what they are narrowing.
3. Content after one 24px gap. Gaps are not doubled by margins.
4. Counts use the `count` prop (a figure after the label, for example "Orders 3").
5. Phone (390px): no horizontal page scroll. Tab strips scroll inside themselves on one line. Filter choices wrap beside their label.
6. Reduced motion: the top has no motion of its own.

The pages the rule applies to: Projects, one project, Profile, Ledger, Orders, Settings. Profile and project tabs keep their plain labels.

The Ledger's kind filter is a `PaperSelect` labelled "Show".

## Data states

Data-honesty rules, current on this base. The principle:

- **Every displayed value says its source and status.** Production shows real values or an honest empty state. It never shows a sample number, a fixture, a made-up level or a made-up price.
- **Sample preview is off in production.** Fixture data (Community Era and Show & Tell, Expeditions missions and rewards) appears only outside production or when `NEXT_PUBLIC_LOADOUT_SAMPLE_PREVIEW=1` is set. Each enabled preview surface carries a visible "Sample preview" label, including a direct Show & Tell or Expedition page.
- **Honest empty lines.** Production Era pages say "Coming soon. There is no live Era yet." Expeditions say "Expeditions are not open yet." These are the only "coming soon" lines the platform uses.
- **Zeros are real zeros.** A builder with no approved time reads `LV.0`, `0 h approved`, `0 XP` and "Not started". There is no pending-hours reader for these surfaces, so the page does not imply pending time.
- **Shop prices are provisional.** Catalog and item pages, and the wishlist where catalog prices appear, carry a visible Provisional callout that prices, level gates, availability, stock and fulfilment are not confirmed. Ordering is behind the `shop-ordering` flag; the server refuses an order while it is off. The details are in [shop-and-money.md](shop-and-money.md).
- Primitives: `Callout` and `EmptyState`. Explanatory copy is visible text, not colour and not motion.

## Placeholders for things not connected

- **`ConnectionPlaceholder`** (`ConnectionPlaceholder.tsx`). A dashed frame with a pixel name, one status tag and one plain sentence. Optional controls are disabled, with the reason shown beneath. It holds no data and makes no network call. It is used on sign-in (see [focus-and-sign-in.md](focus-and-sign-in.md)), Settings, and the project page's Hackatime box.
- **`HardwareFunding`** (`HardwareFunding.tsx`). On Hardware projects only: a Bill of materials and a funding row. The funding checkbox and amount field are disabled with the reason beneath. The Ore line is converted to dollars with the rate in `lib/platform/funding.ts` and rounded up. The group has a label, the controls are native, and the amount field is described by the Ore and status lines.

## Impersonation

`ImpersonationBanner.tsx` is mounted in both the shell layout and the focus layout. The capability is off unless `LOADOUT_IMPERSONATION_ENABLED=1`.

- A valid, active impersonation shows a sticky banner that names the subject and the staff actor. It stays through navigation and refresh.
- It says `READ ONLY` while writes are disabled, and `WRITES ENABLED` when the explicit write flag is on. Meaning is in text, not colour.
- The end action is a native button and returns to the staff view.
- An expired, revoked, banned, erased or disabled impersonation never shows the banner. Authorisation and write enforcement come from server-validated state.
- The banner wraps on narrow screens and does not cover page content or change scrolling. No animation.

## Participant forms (`/form/[key]`)

A focused response sheet on the focus frame, not in the dashboard shell. It answers an owner-authored form linked from the reviewer editor.

- Open the link: read the signed-in viewer first. A signed-out visitor sees the sign-in destination, not the form.
- Unknown keys return the normal 404. The form respects `open` and `closeAt`.
- States: already received (once per person), closed, not ready (no valid questions saved yet), open, validation error, saved.
- Each question is a required textarea of up to 4,000 characters, in saved order. Field names and IDs come from position; owner-written keys are data only.
- On submit the server signs the person in again, rejects impersonation writes, reloads the saved form, checks every answer and creates one pending submission. Concurrent requests create one row.
- Validation failure: an error summary that takes focus and links to the answers, and an inline error on each field. The send button is disabled while sending and exposes the busy state.
- If the form closes or its wording changes while open, the write returns a reload message rather than attaching old answers to new questions.
- Responses are personal data: they appear in the person's account export, and erasure removes them.

## Not-found pages

Two versions, both answer 404 with `noindex`:

- **Shell** (`(shell)/not-found.tsx`). Unknown `/dashboard/...` addresses and a missing record on a shell page. The rail (or the phone bars) stays.
- **Focus** (`(focus)/not-found.tsx`). A missing record on a focus page, such as the Ship page of an unknown project. No shell.
- Addresses that match no route at all go through `(shell)/[...missing]/page.tsx`, which only calls `notFound()`.
- The map (`not-found/map.ts`). Title "This page is not on the map". The lead says "Nothing is at <path>. Pick a place and carry on." Six places, taken from the navigation: Projects, Explore, Shop, Community, Ledger, Profile. Each is a button with its address and a one-line note. The path is shown in the mono face, cut at 80 characters and stripped of control characters.
- Layout: a title block, then one sheet holding a "You are here" cross and two columns of three equal rows. Trails are drawn between them. When the text is too large for two columns, the places stack and the trails are not drawn.
- Interaction: pointer hover or keyboard focus inks the trail to the place. Pointer and keyboard are the only inputs; nothing delays navigation.
- Motion: opacity only, under 300ms in all, pointer only. None with reduced motion or the Reduce motion setting.

## Atmosphere and text

- **Film grain** on every platform page, from `PlatformBackdrop.tsx`. It follows the grain preference and reduced motion, and never takes input. The homepage's scroll darkening is not used here, so a platform page keeps its colours from top to bottom.
- **Ambient koi** (`components/brand/AmbientKoi.tsx`, `KoiPond.tsx`) are off by default. They appear only when the "Ambient koi" display preference is on. They are `aria-hidden`, never focusable, still under reduced motion or the Reduce motion setting, hidden in forced colours and print, and off when Hide ASCII drawings is on.
- **Text floor.** Platform body text is 15px, and it scales with the reading-size setting. Labels are 14px. Nothing is below 12px. The Docs keep their own sizes. The older 0.75 / 0.8125 / 0.875em tiers are gone; the design system's "Text minimums" (line 245) replaced them.
- **Copy rules.** No em dashes or en dashes in visible text; hyphens only. Plain words, short sentences. Forms have visible labels above the inputs, errors below, and no placeholder-only labels.

## Themes and breakpoints

- Both themes use the `--pf-*` tokens only: graphite `#222627` and blue accent in dark, stone `#DDD3BF` and rust in light (see [DESIGN.md](DESIGN.md) and `ui-theme.md`). No new colour is added for the shell.
- Breakpoints in the shell's CSS include 900px (rail, or phone bars and sheet), 560px (stacked rows) and 719px (narrow rules in `modal.css`).
- The rule at every width is no horizontal page scroll, from 320px up. The width checks live in the e2e specs listed under Guards.

## Accessibility

- The skip link is first. Tab order follows the visual order. There is no focus trap outside dialogs.
- Visible focus on every control (the 2px global outline). Forced colours use system colours.
- Escape closes the More sheet, the account panel and every modal, and returns focus to the opener.
- Reduced motion and the Reduce motion setting turn off every transition and loop on the platform.
- Targets are 44px at least. Colour is never the only signal. Axe runs on every platform page in both themes.

## Audit checklist

Audit checklist (from the 9 Dec 2026 repair pass). A UI audit's defects are fixed, not reproducible, or declined with a reason. A defect is one of:

- text that overlaps, breaks mid-word or is clipped, at 320px wide or at 200% reading size with larger controls;
- a control whose state cannot be told apart, a focus ring that cannot be seen, or a target under 44px;
- content unreadable in one theme, or a theme switch that a screen ignores;
- a raw value where an existing token has the same value.

Out of scope for a repair pass: new features, copy rewrites, policy changes, removing owner features (the Display tab, the Docs tab, the mascot, the depth markers), and breakpoint or z-index changes that move layouts. Every changed screen holds at 320, 375 and 1280 wide, in light and dark, at reading size 100% and 200%, with focus visible and no sideways scroll.

## Owner questions

1. Explore route loading state: add one, or keep none. **[owner: confirm]**
2. The Overview removal of 16 Nov 2026 is the current state. If the owner wants a summary page back, it goes in Projects first. **[owner: confirm]**
3. Whether a count of Toolbelt slots belongs on the platform as well as the homepage. **[owner: confirm]**
