# Participant 404: the paper map

Status: spec for `feature/participant-paper-v2`, 5 December 2026. Identity is the locked Field Zine theme (`docs/design/system/ui-theme.md`); this file adds no token, face or colour. The public 404 (`app/not-found.tsx`) keeps its own design and is not changed.

## Design read

A signed-in builder followed a stale or mistyped address. They need to know that in one glance and get back to real work. The page is a small hand-drawn route map on one sheet: a "You are here" cross, dashed trails, and the six real sections as paper tags. Choosing a tag with a pointer or the keyboard inks the trail to it. That is the only playful part.

What makes it recognisable: the inked trail from the cross to the place you are about to open.

## Where it appears

| Boundary | File | Shows for |
| --- | --- | --- |
| Shell | `app/(platform)/dashboard/(shell)/not-found.tsx` | Unknown `/dashboard/...` addresses and a missing record on a shell page. Sidebar and top bar stay |
| Focus | `app/(platform)/dashboard/(focus)/not-found.tsx` | A missing record on a focus page, such as the Ship page of an unknown project. No shell |

A nested not-found file only answers a page that calls `notFound()`. Addresses that match no route at all need `(shell)/[...missing]/page.tsx`, which does nothing but call it.

Status stays 404 with `noindex`. Signed-out visitors and a server with no database keep what the two layouts already show.

## Content

- Title (h1): `This page is not on the map`
- Lead: `Nothing is at <path>. Pick a place and carry on.` Before the browser knows the path: `Nothing is at this address. Pick a place and carry on.`
- Cross label: `You are here`
- Places, in reading order, with addresses taken from `lib/platform/nav.ts`:

| Name | Note |
| --- | --- |
| Projects | Your builds and journals |
| Explore | What others are building |
| Shop | Items and expeditions |
| Community | The Era and events |
| Ledger | Ore earned and spent |
| Profile | Your tracks and activity |

The path is plain text in the mono face. It is decoded where that is safe, stripped of control and direction-override characters, and cut at 80 characters.

## Layout

- Title block first (`PageHeader`), so the account chips never sit over a sheet. Then one `Panel` sheet holding the map.
- Shell: the page is at most `--pf-narrow` wide. Focus: the 560px focus column.
- Map: the cross, then two columns and three rows of equal height. A trunk runs down the middle and a short branch reaches each place. One layout at every width.
- When the map is too narrow for two columns of words (large reading size on a phone), places stack in one column and the trails are not drawn. This follows the text size, not the screen size.

## Component

Each place is a secondary `Button` with an address: at least 64px tall, name in the pixel face, note under it in muted mono. The name is the accessible name; the note is its description. No filled button: six equal choices.

The list sits in a `nav` named `Places to go`. Trails and the cross are `aria-hidden`.

## States

| State | Look |
| --- | --- |
| Rest | All trails faint and dashed |
| Pointer over a place | Button lift and underline; the trail to it is inked in rust, trunk first, then the branch |
| Keyboard focus | Shared focus ring; the same trail, at once, with no animation |
| Pointer on one place while focus is on another | Only the pointer's trail is inked |
| Touch | Faint trails; a tap opens the place at once |

Tab order is reading order. Enter opens a place. No custom keys and nothing delays navigation.

## Motion

Opacity only: each part of the trail fades in over 100ms, 60ms after the one before, ease-out, no bounce, under 300ms in all. It leaves at once. Pointer only. None with `prefers-reduced-motion` or the Reduce motion setting; the inked trail is then there at once.

## Accessibility

One h1. Targets at least 44px. Colour is never the only signal: the chosen place also has the focus ring or the underline. Forced colours draw trails in system colours. Hide extra markings removes the faint trails and the cross. No horizontal scroll at 320px or 390px, including long paths.

## Acceptance

1. Unknown `/dashboard/x` shows the shell version; unknown project Ship shows the focus version; both answer 404 with `noindex`.
2. Six named links lead to the six real sections.
3. Keyboard alone reaches every place and opens it.
4. Reduced motion shows final states with no transition.
5. No horizontal scroll at 390px; targets at least 44px.
6. No design-debt finding in the new files; no new console error.
