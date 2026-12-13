# Public homepage: Marker pass entrance, shift stamp, console greeting, 404 names

**Status:** 13 Dec 2026, working brief for one pass on `design/mine-marker-pass`. Built from the first batch of `internal/reports/codebase-audit-2026-12-10/mine-fun-brainstorm.md`, which the owner approved for building; the report's recommended defaults are used for every open question it lists. Not reviewed by the owner. A record once built; the [design system](../../docs/design/system/design-system.md) stays the authority.

**Surface:** the public homepage at `/` (entrance, shift stamp, console greeting), the public Docs layout (console greeting only), and the public 404 (`app/not-found.tsx`, name lines). Not the participant platform, not the reviewer desk, not the cave-in page, not the platform's map 404.

**Binds to:** [`DESIGN.md`](DESIGN.md), the design system (Depth markers, Error pages, Motion, Voice), [`homepage-layout-motion-record.md`](homepage-layout-motion-record.md) and [`mole-record.md`](mole-record.md). No new colours, fonts, sprites, images, SVG, dependencies or schema. Every colour comes from the homepage tokens (`--bg`, `--fg`, `--mut`, `--ac`, `--ln`, `--glow`, `--depth-rim`). No number, date, prize, Ore, level or eligibility wording in any new copy.

## Design read

Reading this as: small, earned surprises for teenagers who poke at a mine-themed site, which must never get between a reader and the page. The bet: reuse the site's own signage (the depth marker, the footer stamp, the rock-bottom page) so each surprise looks like it was always part of the field manual, not a bolt-on game layer.

Direction: industrial signage, unchanged. Dials: variance 2 (no new layout), motion 3 (one 520 ms sweep per tab session, one 300 ms stamp press on request), density unchanged.

Counterfactual test: a generic site would ship a logo splash or confetti. Here the entrance is the existing depth marker passing once, and the egg is the existing ink stamp. Neither exists outside this identity.

## 1. Marker pass entrance

**What it is:** on the first homepage load in a tab, one depth-marker band (dashed rule, hatching, dashed rule; no numeral, no label, no text) sweeps from just above the viewport to below it in 520 ms. The part of the screen the band has not reached yet sits under a light shade that travels with the band, so the page is readable the whole time and is uncovered from the top down, as if descending past a level marker. No cover, no wait, no spinner, no logo.

**Timeline (520 ms, one iteration, `animation-fill-mode: both`):**

| Time | Band | Shade |
| --- | --- | --- |
| 0 ms | parked above the viewport (`translateY(-56px)`), opacity 0 | hangs under the band, 100vh tall |
| 0 to 80 ms | fades to opacity 1 | fades in with it (about 30% darkening) |
| 80 to 480 ms | travels to `translateY(100vh)`, `cubic-bezier(.45, 0, .2, 1)` | passes down with the band, uncovering the page |
| 480 to 520 ms | below the fold | below the fold; then the attribute is removed |

**Look:** band 56 px tall, `--bg` ground, dashed 1 px `--mut` rules top and bottom, hatching at 135° from `--fg` at about 10% (between the marker's 6% rest and its lit state), and a second hatching layer in `--glow` masked to a soft pool at the band's centre, as if the lamp lights the marker as it passes. Shade: dark theme `--depth-rim` at 35% (about 30% black); light theme `--fg` ink at 16% over the beige, so the paper dims rather than turning grey. The hero's own 800 ms entrance and scramble run at the same time; nothing is delayed.

**Switching (decided before first paint):** the root layout's pre-paint script, which already sets `data-motion-paused`, sets `html[data-entering="1"]` only when all hold:

1. motion is not paused (`prefers-reduced-motion` and the stored Reduce motion);
2. no contrast mode: not `prefers-contrast: more`, not `forced-colors: active`, not the stored Strong contrast;
3. Hide extra markings is not stored (the band is a marking);
4. `location.pathname === "/"` and `location.hash === ""`;
5. the navigation type is `navigate` (not `reload`, not `back_forward`, not unknown);
6. `sessionStorage` has no `loadout-mine-entered`. The key is written at the moment the script decides to play. Storage that throws counts as seen: no play.

The decision is a pure function, `shouldEnter(env)`, in `app/_components/entrance-script.ts`; the script inlines that function's source, so the unit tests and the page use one rule.

**Element:** `MineEntrance` (client) renders `<div class="mine-pass" aria-hidden="true"><i class="mine-pass-band"></i></div>` inside `.home`. It is `display: none` unless `html[data-entering="1"]`, and also hidden under paused motion, reduced motion, strong contrast, system contrast and forced colours, so a mid-sweep preference change removes it. `position: fixed; inset: 0; overflow: hidden; pointer-events: none`, above the nav (`z-index: 60`) and below the focused skip link (100). Never focusable. Transform and opacity only.

**Ending:** the attribute comes off on the band's `animationend` (`MineEntrance`), on a 900 ms failsafe timer started by the pre-paint script itself so it never waits for hydration (a mid-sweep Reduce motion stops the animation, so `animationend` never fires), on `pageshow` with `persisted` (bfcache never replays it), and when the homepage unmounts mid-sweep. With no JavaScript the attribute is never set, so the band never shows.

**States:** first visit (plays), reload (no), second visit in the tab (no), new tab (plays again), deep link with a hash (no), back/forward (no), reduced or paused motion (never, no flash), contrast modes (never), Hide extra markings (never), any other path including `/docs`, the 404 and every `/dashboard` route (never), storage blocked (never), slow hydration (the band finishes on CSS alone; the failsafe clears the attribute later with nothing visible).

## 2. Shift stamp (Konami code and logo taps)

**Triggers (homepage only):**

- Keyboard: ↑ ↑ ↓ ↓ ← → ← → B A. Letters are case-insensitive. Ignored: held keys (`repeat`), any key with Ctrl, Meta or Alt, keys typed in `input`, `textarea`, `select` or `contenteditable`, and keys while a modal dialog is open. No `preventDefault`: arrows still scroll. No on-screen progress.
- Touch and pointer: five activations of the header logo (`.nav a.logo`) within 3 seconds. Each still follows its normal `#top` link. Keyboard Enter on the logo counts too.

Both are pure, unit-tested matchers in `app/_components/home/secret-code.ts` (a sliding key buffer and a tap counter); `ShiftStamp.tsx` is the thin host.

**Effect:** an ink stamp in the footer stamp's style (3 px `--ac` border with the inset double rule, `--ac` ink, Pixelify Sans, the same pixel wear mask as `.stp`, rotated −7°) presses onto the middle of the viewport: "GLÜCK AUF" with a small "★ SCHICHT ★" line under it (`lang="de"`). Entrance 300 ms: from 1.5× scale, −14° and transparent to rest, `--ease` (no bounce). It stays about 3.8 s, then fades over 200 ms. "GLÜCK AUF" stays on one line: 32 px type on desktop, 24 px at 560 px and below. The worn mask applies to the ink only; a plain `--bg` backing sits under it, so the holes show paper rather than the page text beneath.

**Dismiss:** Escape, any click or tap anywhere, or the timer. The stamp has `pointer-events: none` and is `aria-hidden`; it never takes focus, never traps focus, and the page keeps scrolling and taking clicks underneath. A second trigger while it shows restarts the timer.

**Screen readers:** one visually hidden `role="status"` region, always present, receives "Glück auf!" when the stamp shows and is cleared when it ends.

**Off switches:** Reduce motion and device reduced motion: the stamp appears and disappears with no movement. Hide extra markings: the stamp never appears and nothing is announced. Strong contrast and forced colours: the stamp shows in system colours with no mask. Storage: none (the report allows localStorage only for an off switch, and the existing preferences already are that switch).

## 3. Console greeting

Once per page load on the homepage and the public Docs: one `console.info` with a small styled heading line and a plain line: "Glück auf! You found the shaft." / "LOADOUT is built in the open: read the Docs at /docs and the code at <siteConfig.githubUrl>." / "psst: ↑ ↑ ↓ ↓ ← → ← → B A on the homepage." No personal or staff detail, no programme claim, no status, no secret. Nothing on screen.

## 4. The 404 knows names

The existing 404 is unchanged for every other path. For these paths (case-insensitive, one segment) the second sentence of the lead is replaced by one line, and where the characters Doc has a section a text link to it is added at the end of the lead:

| Path | Line | Link |
| --- | --- | --- |
| `/orry`, `/mole` | "This tunnel is Orry’s, and he is not sharing it. He digs near the bottom of the homepage and turns up when he feels like it." | Meet Orry → `/docs/characters#orry` |
| `/goose`, `/duck` | "No goose down here. Goose Lee is a duck, and he isn’t down here either." | Meet Goose Lee → `/docs/characters#goose-lee` |
| `/hannes` | "Hannes isn’t on this level. He taught Orry to mark safe routes, so take one back up." | Read about Hannes → `/docs/characters#orry` |
| `/jerry` | "Jerry isn’t on this level. Whoever you’re after, the way back is up." | none |
| `/dig` | "You can stop digging. This is as deep as it goes." | none |
| `/shaft` | "Wrong shaft. This one only goes down." | none |

Copy rules: every statement is already in `content/docs/characters.md` or the design system (Orry turns up at the bottom of the homepage; Goose Lee is a duck despite his name; Hannes taught Orry to mark safe routes). Nothing about the Slack bots, the mine accident, the treasure hunt or Jerry's role. The server render keeps the default copy (the server does not know the path), and the browser swaps in the name line after hydration, exactly as the requested path already appears. The tag, title, buttons, numeral, lamp and status code are unchanged.

## Responsive

- Entrance: same at every width; the band spans the viewport and travels 100vh, so tall screens see a faster sweep (accepted in the report).
- Stamp: centred with `position: fixed`, one line, never wider than the viewport minus 32 px (checked at 390 px); 24 px type at 560 px and below.
- 404 lines wrap inside the existing lead width; the link is inline text with a 44 px tall hit area through padding, not a new button.

## Accessibility

- Nothing new takes focus; no new keyboard trap; Tab order unchanged.
- Contrast during the sweep: dark text about 12:1 drops to about 7:1 under the shade for under half a second; light ink on beige stays above 7:1. axe runs with the band mid-flight in both themes.
- Stamp `--ac` on the page: blue `#5E9EF4` on `#222627` (about 5.9:1) and rust `#C4491F` on `#DDD3BF` (about 3.9:1, large 24 px bold text, passes 3:1). It is decorative; the status region carries the meaning.
- 404 links use the existing `.rb` link style and its focus ring.
- Reduced motion, Pause motion, strong contrast, forced colours and Hide extra markings as above.

## Acceptance

1. First homepage load in a fresh tab sets `data-entering` before first paint and clears it within 1 s; a reload and a second visit in the same tab do not set it; reduced motion, stored Reduce motion, `/#faq` and `/dashboard` routes never set it; the nav and the Accessibility tab take clicks mid-sweep.
2. The Konami sequence and five logo taps (touch) each show the stamp and announce "Glück auf!"; Escape and a click dismiss it; typing the sequence in a text field does nothing; with Hide extra markings it never shows; with Reduce motion it has no animation.
3. `/orry`, `/goose`, `/hannes` and the other names show their line with a 404 status; `/definitely-not-a-page` keeps the default copy.
4. axe has no serious or critical violations at 375 and 1440 px in both themes on the homepage (band and stamp visible) and a 404 name page.
5. `bun run design-debt` counts do not rise; unit tests cover both matchers, `shouldEnter`, the script string and the name map.

## Build handoff

Implemented in this branch by the same pass (Next.js App Router, existing homepage CSS; no design-system library). Implement exactly this spec; do not redesign the homepage, the 404 or the stamp style.
