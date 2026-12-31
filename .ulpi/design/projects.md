# Projects: list, create, project page, journal and ship

**Status:** record of the participant projects area as it is built on this base, written from the code on 15 Dec 2026. It replaces the project, wizard, journal, Lapse, Hackatime and ship-field briefs of Nov and Dec 2026 (removed; see git history). Where a dated brief and the code disagree, the code wins. Items the owner has not settled are marked **[owner: confirm]**. The shell and the shared controls are in [platform-shell.md](platform-shell.md); the focus pages (wizard, ship, journal writer) are described in [focus-and-sign-in.md](focus-and-sign-in.md).

**Surface:** `/dashboard/projects` (list), `/dashboard/projects/[id]` (owner page and its tabs), `/dashboard/projects/new` (wizard, a focus page), `/dashboard/projects/[id]/ship` and the journal writer (focus pages), `/dashboard/tracks/[track]` (track page), and the public project view (`PublicProject.tsx`). Components are in `apps/landing/app/_components/platform/`; rules are in `apps/landing/lib/platform/`.

**Guards:** `e2e/projects.spec.ts`, `e2e/wizard.spec.ts`, `e2e/ship.spec.ts`, `e2e/journal-writer.spec.ts`, `e2e/core-box.spec.ts`, `e2e/platform.spec.ts`, `lib/platform/wizard.test.ts`, `lib/platform/lapse.test.ts`, `lib/platform/ship-gate.test.ts`, and `bun run design-debt`.

## Design read

The builder's own project, read as a working record. The list is a calm grid. The owner page reads as a loadout: where the build stands, the one next step, the track and its level, the tools equipped, and the ship checks still to pack. Everything the project carries or still needs is drawn as a flat slot or a plain word. The look is the locked Field Zine theme: paper sheets, pixel headings, hard edges, one filled action per screen.

## Projects list

- Header: the title, one lead line (how many projects, and the hours waiting for review when there are any) and the one filled button, "+ New project". No greeting, no widgets, no Next up box. With no project yet the empty state holds the button instead.
- A section line, "Your projects", with a hatched rule and the count.
- Grid of project cards. The status and the track are plain text. The cover keeps the track colour and an initial; no cover badges.
- A dashed "New project" slot sits last in the grid.
- Under 640px the same cards (one list, never two) draw as plate rows: a small cover, the name, the track and approved hours, one status, and the track colour on the left edge. The lead line and the slot are left out, and the button reads "+ New".
- Empty: one `EmptyState` (`ProjectsEmpty.tsx`) with one primary action, "Start a project" (test id `new-project`). A small static ASCII drawing is decoration, `aria-hidden`, and hidden by the Hide ASCII drawings preference. The grid and tile are not rendered.
- Loading: a header-shaped skeleton and card skeletons (`loading.tsx`).
- **Not built:** the "Now line" in the removed Projects brief (see git history), one line above the grid with the longest wait for review or the next missing check. The code has no such line. **[owner: confirm]** whether it is still wanted.

## Owner page

Direction B (the loadout page, 10 Dec 2026) is the page that ships. Direction A, the build sheet, is removed; its record went with it.

- **Header.** Back link to the list, status, track as plain text, handle, the started date, and the cover at the right (the cover is beside the identity only). The title is the page's one `h1`. The description follows.
- **Route and next step.** The stage strip (`StageProgress.tsx`) reads Draft, Logging, Submitted, In review, then Approved or a returned outcome. The next-step block carries the one filled button on the page.
- **Loadout sheet** (`ProjectLoadout.tsx`, `project-loadout.css`). One paper sheet, headed "Loadout", with three flat compartments:
  - **Track level.** A 64px slot with the track drawing, the track name in its ink and `LV.n`. Below it, the level meter and the hours to the next level.
  - **Toolbelt.** "n of 2 slots in use". Two slots: an equipped tool shows its title and status word; a free slot reads "Free slot", with an "Open Toolbelt" link to the tab. A confirmed use has a solid edge, a pending one a hatched edge.
  - **Ship kit.** One 16px slot per ship check: packed solid in the track colour, missing dashed, waiting hatched. Each slot is hidden from screen readers; the words beside it carry the meaning, including the existing "N ship checks left." line and the named missing checks.
- **Tabs.** Journal, Ship, Toolbelt and Settings (`ProjectTabs.tsx`). The open tab is `?tab=`, changed in place without a navigation. Arrow keys, Home and End move between tabs.
- **Rail.** Stats, links, collaborators, the cover upload, and the activity heatmap (`ActivityHeatmap.tsx`).
- **Layout.** Two columns only from 1100px, from the tabs down: the main column and a 300px rail. From 640px to 1099px, track and Toolbelt sit side by side and Ship kit is full width below them. Under 640px everything stacks in DOM order. At 150% and 200% reading size, one column everywhere.
- **Panels.** Each distinct area is one shared `Panel` with its own title, and a Panel is never placed inside another Panel (rule from the 29 Nov 2026 project pages brief, removed; see git history). The Journal tab's timeline and entries sit in their own titled Panel. The heatmap has its own titled Panel.
- **Accessibility.** Heading outline: `h1` title; `h2` for Next step, Loadout, Project stats, Project links and Collaborators; `h3` for Track level, Toolbelt and Ship kit. The slots and the meter are `aria-hidden`. Colour is never the only signal: packed, missing and waiting differ by fill, dashed border and hatch. Forced colours: packed slots take `CanvasText`, missing ones dashed `CanvasText`, waiting ones an outline.
- **States.** Draft with and without entries, needs changes, submitted, in review, approved, rejected, banned, no track, no tools, one tool pending, both slots used, equips closed, every check packed, Hardware (Lapse and bill-of-materials checks), uploads on and off, and created notice.

## Create a project

The wizard's steps, the room layout and its states are in [focus-and-sign-in.md](focus-and-sign-in.md). The rules that belong to the project record:

- The track is the one choice that decides the kind (`kindOfTrack`). Tools, Systems, Compute and Hardware are the four tracks. Research Mode is a modifier, never a fifth track.
- Coding hours on the Links step is a neutral waiting row, not a block. It never shows a number and never invents a project. When Hackatime is off or not configured and nothing is stored, the row says so. A failed lookup shows the same row with a "Try again" text link. A linked account shows the Hackatime panel, which keeps consent, mapping, refresh and unlink working.
- Hardware Build step: a build-file checklist. Creation never requires build files. Unmet items say "Not yet" in words; met items show the tick and say "Done". The ship gate is not changed by this step.
- A track step is not a draft. The remembered track is never written into the session draft.

### Creation effect (the pencil)

After a project is created, a paper slip shows a pencil writing the new project's name. The page already says the project was created, so the slip is decoration: it is hidden from assistive technology and takes no pointer input. It is one of the three paper effects the platform allows (owner decision, 5 Dec 2026; the other two are the ship stamp and the journal tape).

- The 3D pencil is downloaded only when the builder has not paused motion. A failed download leaves the flat pencil (`FlatPencil`), which is not an error.
- With reduced motion, from the system or the builder's setting, the slip does not animate (`still` in `CreationSlip.tsx`).
- The effect is mounted once in the root layout and draws nothing until a project has just been created. It sits in an error boundary that renders nothing, so a failure never reaches the error screen (`apps/landing/components/effects/creation/`).

## Hackatime link (consent and mapping)

Hackatime is connected through the Links step only, and only when `HACKATIME_LINK_ENABLED` and the provider configuration are complete (`lib/platform/hackatime/oauth.ts`). On this base the link is not live (owner decision: Hackatime OAuth not live); the Links step shows the honest "not connected" placeholder.

When the link is on:

1. Before Connect is available, the builder sees the data-use disclosure and must tick consent. The disclosure says LOADOUT reads Hackatime project names and daily time spans for the most recent 120 days (`HackatimeProjects.tsx`). Hours shown are summed from those spans; totals are not stored. Time synced before that window stays until unlink.
2. Connect starts a short-lived, single-use authorisation attempt and redirects to the provider. No project or time data is fetched before consent.
3. On return, LOADOUT exchanges the code on the server, verifies the account through the configured user-info endpoint, stores the consent version and timestamp with the link, and then reads project names and time spans.
4. A linked builder sees their real Hackatime projects, coding time and any current mapping. Selecting projects maps them to the new LOADOUT project when it is created.
5. Refresh is rate-limited. Relinking to another account repeats consent and replaces the old data. Unlink removes the stored tokens, link, project rows, mappings, consent and time rows.
6. Only a verified provider account can be linked. There is no user-ID field.

Required states: disabled, incomplete configuration, unlinked with consent unchecked, consent ticked, redirecting, linked with projects, linked with no projects, refreshing, refresh throttled, provider or API failure, relinking, unlinking. If the feature is off while stored data exists, the removal control stays. Layout: the project list is in a bounded scroll area, two columns when wide and one on phones. Results and refresh use a polite status region.

## The ship record fields

These fields sit in the project Settings form (`ProjectSettingsForm.tsx`) and in the Ship flow (`ShipPanel.tsx`). They are saved while the project is editable.

| Field | Rule |
| --- | --- |
| Capability Statement | Plain text, 500 characters at most. Hint: "What new technical capability does this project create, expose, improve, automate, accelerate, or make easier?" (`ProjectSettingsForm.tsx` and `ShipPanel.tsx`) |
| Open-source licence | Plain text, 100 characters at most. No licence catalogue and no whitelist. |
| Research Mode | An optional checkbox. A modifier, never a fifth track. |
| AI use categories | Seven, exactly: No AI; Research / explanation; Debugging; Autocomplete; Code generation; Asset generation; Other. |
| AI estimate | A whole percentage from 0 to 100. Otherwise "Enter a whole percentage from 0 to 100." No threshold is shown or enforced. |
| AI-generated work description | Plain text, 500 characters at most. |

- The Ship flow shows these fields before the confirmation step. The review step summarises the supplied declaration in text before the builder confirms.
- Empty new fields add no ship blocker. Existing projects load and save with the fields empty.
- Invalid values, an unknown category or an out-of-range estimate return an inline error and save nothing.
- Refresh and back navigation use the server-loaded values. No local draft is kept for these fields.
- Open policy boundaries, not decided: whether the categories, the estimate or the description are mandatory; whether "No AI" excludes the other categories (the form stores what it is given and does not reconcile); whether a licence name must match an accepted list (the field stores a name and nothing more). **[owner: confirm]** each.

## Journal

- **Entries.** The owner's journal sits in the Journal tab: a titled Panel for the timeline, with the start marker, newest first. Each entry is a titled Panel holding author, date, relative time, logged hours, the Markdown body, photos, and edit and delete. Actions wrap on phones. Edit and delete follow the existing rules for locked journals and reviewed entries.
- **Due and locked callouts.** A due hint is a warning Callout. A locked journal is an info Callout with one titled locked state. The empty state is one quiet sentence and one action.
- **Writer.** The new and edit entries are focus pages (see [focus-and-sign-in.md](focus-and-sign-in.md)).
- **The 8-hour rule.** The plan asks for a journal entry at least once every eight hours. Its messages are unchanged.
- **Saved entry tape.** A saved entry card gets a strip of matte paper tape from its upper trailing edge (`components/effects/tape/JournalTape.tsx`, `saved-journal-entry.ts`). The strip uses the paper tokens, never the warning colour. It plays once, in 260ms, when the writer returns a confirmed save; a card saved earlier renders the finished strip. The mark is decorative and `aria-hidden`. Reduced motion and the pause setting show the finished strip at once.
- **Ship stamp.** After an accepted ship submit, the submitted view shows a slightly off-square ink mark in the heading colour. It settles into place over 320ms on arrival from a successful submit only. Direct visits show it at rest. It is decorative. Submission and status messages stay real text.

## Lapse recording (Hardware)

- Hardware ships need at least one valid Lapse URL on a journal entry (`lib/platform/ship-gate.ts`). Software ships are unaffected.
- One valid recording per Hardware project is the rule until the cadence is decided. Neither the code nor `plans/ROADMAP.md` sets a cadence.
- Lapse links are private evidence. The participant who manages an entry sees its URL. Reviewers see submitted URLs. Public viewers and other participants do not, and the links never appear in public project pages, profiles, API responses or exports to other people.
- The reviewer side of Lapse (evidence on the desk, and links shown to reviewers only) is in [reviewer-evidence-real-data.md](reviewer-evidence-real-data.md).
- `LOADOUT_LAPSE_HOSTS` is a comma-separated hostname allowlist (`lib/platform/lapse.ts`). While it is empty, an HTTPS URL is accepted and labelled "not verified; check manually". **[owner: confirm]** the official host list.
- Invalid schemes, user information in the URL, overlong URLs and host mismatches are rejected.
- States: loading ("recording links are loading"); no entries (explain that a recording attaches to an entry, and link to create one); entry without a link (labelled field, save, inline error, saved status); entry with a link (saved URL, edit field, remove); host list empty (accepted but unverified); locked or reviewed entry (read only); failure to load or save (a plain retryable error that keeps the existing evidence).
- Reviewer evidence shows a valid URL as ordinary link text with `target="_blank"` and `rel="noopener noreferrer"`. Nothing is embedded or previewed.

## Public project view

`PublicProject.tsx`. Visitors see the same project and its evidence without owner-only controls. The title sheet has the cover at the right. Facts are large figures. Links and Toolbelt sit side by side, then the journal and comments, each in a titled Panel. Visitors never see Ore. Draft notices show on drafts.

## Track page

`/dashboard/tracks/[track]`. The track name is the `h1`, with a one-line lead. A link-mode segmented control switches the track. A level strip (`LevelStrip.tsx`, `LevelCells.tsx`) shows the level, the hours to the next level, the shop discount the builder has earned in the track, the cells and the coupon levels.

## Ship and project rules

- Stage labels: Draft, Logging, Submitted, In review, Approved (`lib/platform/project-stage.ts`). A ship parked for its final checks and a second pass sit at In review.
- Ship checks (`ShipPanel.tsx`): each row shows its state in words, Done, Blocked or Waiting. A done check is a tick; an unmet check is an empty square with the reason in muted text. No red cross.
- Returned for changes: the Ship panel leads with "Changes requested", then the reviewer's reason and note exactly as saved, then three plain steps.
- The reviewer's Fit Gate panel (the four outcomes and their effects) is in the staff stream, not on this base. See the README index.

## Accessibility

- 44px targets on every control. Focus is the global 2px outline and is not hidden by sticky UI.
- Tabs keep roles, arrow keys and Home and End.
- Colour is never the only signal. Every state has a word or a pattern beside it.
- Reflows at 320, 390, 700, 900 and 1440 wide, and at 200% reading size, with no sideways scroll.
- Motion: the saved-entry tape and the ship stamp are the only animations. Both stop under reduced motion and the pause setting, and show their final state.

## Owner questions

1. The "Now line" above the Projects grid: build it, or leave it out. **[owner: confirm]**
2. Whether the ship fields become mandatory, and at which stage. **[owner: confirm]**
3. The Lapse host list. **[owner: confirm]**
4. Whether a Hackatime list shows on the Links step before the link is live. **[owner: confirm]**
