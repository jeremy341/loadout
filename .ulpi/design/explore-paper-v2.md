# Explore, Ideas and Expeditions: one find line

Status: scoped spec, 5 Dec 2026. Binds to `DESIGN.md` (locked), `paper-platform-v2.md` (owner decisions 1 to 4) and `docs/design/system/design-system.md`. No new palette, type, copy or policy.

## Design read

A tidy-up of three find surfaces for teenage builders on a laptop or phone: the same cut-paper find line everywhere, so searching reads as one habit. Register: product. Variance low, motion none beyond the kit's button press, density unchanged.

## The line

`FindLine` and `PaperSelect` from `components/ui`, unchanged. Search is the quiet paper button. Page code keeps search-as-you-type, address handling and pending state.

| Surface | Search label (name) | Extra controls, in order | Saved |
|---|---|---|---|
| Explore | "Search", hidden as before | Clear (text button, only with text), track select "Filter by track" (hidden label) | star and "Saved N" link |
| Ideas | "Search ideas", hidden as before | sort select "Sort" (New, Top) | none |
| Expeditions (`/dashboard/shop/expeditions`; the old address redirects) | "Search", visible as before | track select "Track", visible | none |

- Explore's "Search tips" disclosure goes. Its sentence stays as one muted 14px line under the find line and is the input's description.
- Explore's result count, "Searching." announcement, "Clear" reset link and private-list line stay where they are.
- Ideas: the status choice and Share idea move to the row under the find line. The Builders and Ideas tabs are unchanged.
- Ideas: an old address with `sort=controversial` keeps that order. The select then also offers it as a third option, so it never shows a wrong choice.
- Explore card text moves to the 15px body token. Card art, kudos and save controls are untouched.

## Flows and states

- Typing: after 300ms the address is replaced and the list re-reads; no scroll jump on Explore or Ideas.
- Enter or Search: submits the GET form and keeps track, saved, status and sort. Explore and Expeditions work without script. The Ideas page shows only its loading placeholder without script (its route loading state, unchanged here).
- Picking a track (Explore, Expeditions) or a sort (Ideas) applies at once with script. Ideas keeps the typed text and adds a history entry, as the old sort links did.
- Back, forward and Clear links copy the address back into the fields.
- Pending: the form is `aria-busy`, and "Searching." is announced where it was before.
- Empty and error states are unchanged.

## Responsive

- Wide: one row. The search box takes the spare width; selects and the Saved link follow.
- 390px: the box and Search share the first row; the extra controls wrap under it. No sideways scroll. Every control is at least 44px tall.

## Accessibility

Native input and select, so keyboard and phone pickers behave as the browser does them. Focus ring is the global one. Clear returns focus to the box. A choice in a select never remounts it, so focus stays put. The open saved view is `aria-current="page"`.

## Acceptance

1. No filled blue Search button on the three surfaces; no "Search tips" disclosure.
2. Existing addresses and query parameters behave as before.
3. 1440px and 390px: no horizontal scroll, targets at least 44px.
4. Lint and typecheck clean; design-debt counts do not rise; no sample labels.

## Build notes (as built)

- Ideas: the sort select lives in `IdeaSearch.tsx` (a client component), not in `IdeaBoard.tsx`. A select that changes the address needs a client parent, and the board is a server component. `IdeaBoard.tsx` only lost its sort links and the `SORT_LINKS` list.
- Ideas: the controversial option is labelled "Controversial" and appears only when the address already asks for it.
- Expeditions: the `.ex-form` grid rules in `expedition-missions.css` were removed because `FindLine` lays the line out.
- The Saved star size and the one-line "Saved N" label come from `components/ui/find-line.css`; `explore.css` adds no rule for them.
- Ideas: the select shows the picked order while that address loads, and a waiting search pause cannot put the old order back.
- Expeditions: the page no longer re-keys the filters on each address. The fields are copied from the address instead, so the track select keeps focus.
- Explore e2e (`explore.spec.ts`) and Ideas e2e (`ideas-board.spec.ts`) selectors were updated for the new controls.
