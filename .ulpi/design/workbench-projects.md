# Workbench: Projects area migration (stage 4, projects)

Status: implemented on branch `wb/projects`. Owner decisions D1 to D10 apply (the locked design system may change, with the doc updated in the same change). Plan sections 4, 6.6, 6.8, 7 and P2a. Skills loaded for this stage: frontend-design-ui-ux, frontend-design, design-taste-frontend, emilkowal-animations. svg-design and the pixel-art skills were not loaded (the one illustration is plain text characters).

Design read: a calm work list and a flat workspace page. The Projects list is a plain grid of flat cards; the project page is one header, text tabs and ruled sections. Brand is allowed in exactly one place here, the first empty Projects state.

## Scope

Projects list (`/dashboard/projects`), the owner project page (`/dashboard/projects/[id]`) with the Journal, Toolbelt and Settings tabs (the Ship tab content is another stage: only its host frame moves), project cards, covers, stage progress, the track pages (`/dashboard/tracks/[track]`) and the level strip, and the project stylesheets (projects-grid, project-column, funding, heatmap kept as is, toolbelt, project-stasis).

## Flows and states

- Projects list. Header (title only; no greeting, no widgets). Optional Now line. Invites when any. Search (only when more than one page). Grid of cards, the dashed New project tile last. Paging links.
  - Empty (no projects): one calm EmptyState with one primary action "Start a project" (test id `new-project`) and a small static ASCII drawing. The drawing is aria-hidden and hidden by the Hide ASCII drawings preference (`html[data-hide-ascii="true"]`). The grid and tile are not rendered.
  - Loading: PageHeader-shaped skeleton and card skeletons.
- Now line (plan P2a). One line of text, above the grid, only when a real value backs it, in this order: a project sent back for changes (status), the longest wait for review (submittedAt, else statusChangedAt), a logging project missing a field the ship checks need (description, track, source address), hours to the next track level (approved minutes summed per track). No value, no line. Sources found: the Project row the page already reads (status, submittedAt, statusChangedAt, track, description, repoUrl, approvedMinutes). Rejected: Hackatime hours, Lapse, ledger (not wired), and the sample track hours (`sampleTrackHours` is invented data, so it never feeds this line). Pure rules in `lib/platform/now-line.ts`, tested.
- Project page. Back link, header (title, one Status, track as plain text, lead, a facts strip, links), one primary "New journal entry" while the journal is open, text Tabs (Journal, Ship, Toolbelt, Settings). State mode: the open tab is `?tab=`, replaced in place without a navigation; keys: arrows, Home, End; `TabLink` opens another tab from inside a panel. Every panel is rendered on the server so the first paint and a reload are right.
- Journal tab: one ruled section, the due hint as a warning Callout, a locked journal as an info Callout, the timeline, and an EmptyState for no entries.
- Toolbelt tab: flat sections, use state as `Status`, Buttons from the primitive, the equip step with Field, Textarea and ActionBar.
- Settings tab: Field, Input and Textarea with inline errors, one primary Save, Pin and Delete as flat sections, Delete through the Dialog primitive.
- Track page: PageHeader (track name, one-line lead), a SegmentedControl (link mode) to switch track, the level strip (level stamp in the display face, hours to next level, discount, twenty cells, coupon levels), two plain links.

## Decisions the plan did not cover

- The dashed New project tile stays at the end of the grid (existing specs and the Stasis anatomy). No second header action, so there is one "New project" action on the page at any time.
- Cover badges on project cards are removed. The status is the one `Status`; the track is plain text. The cover keeps only the track colour and an initial.
- The "pending review" hatching in the level strip is replaced by a lighter solid fill plus the existing "N H waiting for review" text. Hatching carried no meaning a word did not.
- `Status` gained four real Toolbelt states (pending, confirmed, declined, blocked), each with a test.
- The Ship tab panel markup in `projects/[id]/page.tsx` is left as it was, for the stage that owns Ship.

## Responsive and accessibility

Checked widths 320, 390, 700, 900 and 1440; no horizontal scroll; targets 44px; one global focus rule; reading text 16px; text under 13px limited to the 12px floor on cell numbers and chips. Forced colours and reduced motion are unchanged (nothing here animates; the level bar no longer has an entry animation). Cards are one link named by the title, described by the hours line, with a direction arrow in the foot and a border and background response (no lift). Statuses are words.

## Acceptance criteria

1. The Projects page has one header, an optional Now line, and a grid with no cover badges; the empty state is an EmptyState with one action and a hide-ASCII-aware drawing.
2. The Now line never shows a value that is not in the data (unit tested for every source and for the empty case).
3. The project page uses `Tabs`, `Status`, `Button`, `Field`, `Callout`, `EmptyState`, `Dialog` and `PageHeader`-style spacing; no per-feature button, pill or tab classes remain in the migrated components.
4. The project stylesheets are folded into `projects-list.css`, `project-page.css` and `tracks.css`; the matching hunks in `minimal.css`, `platform.css` and `page-polish.css` are deleted; `bun run design-debt` does not rise.
5. Specs for the area are updated to the new markup with the same rigor; axe stays in both themes.
