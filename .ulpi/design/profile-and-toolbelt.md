# Profile and Toolbelt record

Record of the participant profile and the Toolbelt as built. The design system ([design system](../../docs/design/system/design-system.md)) and the code are current. This record does not authorise a change. Last checked against the code on 15 Dec 2026. The reviewer site is separate and is not covered here.

Binds to: [DESIGN.md](DESIGN.md) and the design system's platform sections.

## Owner facts that bind this record

- **Toolbelt rewards are planned, not live.** The Ore amounts below are planned values. Nothing is paid yet: the review gate and payout are not built.
- **Staff pages are not part of this record.** The profile is for participants.

## What the code says, and what the earlier spec said

The first spec (16 Nov 2026) described one long profile page with no followers and no Ore figure. The code has since moved on. This record describes the code. Points the owner has not confirmed are marked **[owner: confirm]**.

- The profile is a set of four views, not one page (see below).
- Follower and following counts, Follow and Block controls, and a confirmed Ore balance are shown on the profile. **[owner: confirm]** that followers and the public Ore balance are intended.
- The Overview shows each track's level to every visitor. Those levels come from the builder's own approved projects. **[owner: confirm]**.

## Rules

- One track per project, locked on submit. Owner decision, enforced in `lib/platform/projects.ts`.
- **The handle is the only public identity.** Other builders see a handle, not a display name or an email. A builder with no handle shows as "a builder", unlinked. Explore search matches the handle.
- **Handle rules** (`lib/platform/profile.ts`, `checkHandle`): 3 to 24 characters, `a` to `z`, `0` to `9`, `_` and `-`, starting with a letter. Reserved handles are refused. "Reserved" and "taken" read the same on purpose.
- **Bio:** up to 160 characters, shown as plain text (never HTML or links).
- **Pins:** up to `MAX_PINNED` = 3 approved, public projects. A fourth pin is refused with "You can pin up to 3 projects. Unpin one first."
- **Toolbelt** (`lib/platform/toolbelt.ts`):
  - A project equips up to two open-source tools (`TOOLBELT_MAX_PER_PROJECT = 2`).
  - Each use has a note of 10 to 500 characters that names a file or feature.
  - Equipping gives no Track XP.
  - A use counts only after the significant-use gate. The gate needs 25 approved hours on the equipping project (`TOOLBELT_MIN_HOURS = 25`), a core use, a journal that shows real use, and a reviewer's confirmation. On the page, only the hours line can tick. The other three read "Checked at review".
  - A project can equip only while it is a draft, logging or needs changes (`EQUIP_STATUSES`). Once it is submitted, equipping closes.
  - A maker can block a builder from equipping their tools. A blocked use reads the same as an unavailable tool, so the block is never revealed.
- **Planned rewards (not live):** 50 Ore once per tool for the builder who uses it; 10 Ore per verified user for the maker; up to 500 Ore per tool per season (`TOOLBELT_USER_ORE`, `TOOLBELT_MAKER_ORE`, `TOOLBELT_MAKER_CAP_ORE`). The numbers appear once, in the Toolbelt section, with a "Provisional" tag and the words "not paid yet". The note has no link: there is no Toolbelt Docs page yet.

## The profile

Routes (`apps/landing/app/(platform)/dashboard/(shell)/`):

- `profile/page.tsx`: your own profile.
- `builders/[handle]/page.tsx`: another builder's public profile. A lower-case lookup. A mixed-case handle redirects to lower case. Your own handle redirects to `/dashboard/profile`.
- Both need a signed-in builder, as Explore does.
- 404: an unknown handle, a banned person, or a person with no handle. A person with no handle has no public URL.

### Views

The profile has four views in its address (`?tab=`), parsed in `lib/platform/profile-view.ts`:

| View | Address | Content |
|---|---|---|
| Overview (default) | no query | Identity, track levels (`ProfileBadges`) and the first three projects. |
| Projects | `?tab=projects` | Every project. Own view: all statuses. Public view: approved projects only. |
| Activity | `?tab=activity` | The activity heatmap (`ActivityHeatmap`). |
| Toolbelt | `?tab=toolbelt` | Tools this builder has equipped, and builders who use their tools. |

- `?tab=journal` is removed. It redirects to the bare profile.
- An unknown value falls back to Overview.
- The page has one visible `h1`: the handle, or "Your profile" when there is none.

### Identity band

- An ID plate: a square paper plate with the handle's first letter, and a strip along the foot in the builder's top track colour. The plate is decoration and is hidden from assistive technology. Text never sits on the track colour.
- The handle, the bio, and the follower and following counts.
- The confirmed Ore balance, which everyone sees. Pending Ore shows for the owner only. The balance is never negative. **[owner: confirm]**.
- For another builder: Follow or Following, and a quiet Block. Follow flips at once and rolls back with a message if the server refuses. Block asks first, because it removes follows both ways. Once you have blocked someone, Follow is gone and Unblock is offered.
- Own view: an Edit profile button. With no handle: a "Choose a handle" block, and the views still render below it.
- Own view, handle and no bio: "No bio yet." Public view with no bio: the line is left out.
- The top track is shown on the own view only, and on the public view only when `PUBLIC_LEVELS_ENABLED` is on. The constant is `false` in `lib/platform/profile-view.ts`.

### Overview

- Track level cards: one per track, with its icon, name, level out of 20, approved hours and a bar to the next level. These are the builder's own approved hours.
- Then up to three projects, with a link to all of them. A pinned project sorts first and has a pin mark beside its title.

### Projects

- Public view: approved projects only. Drafts, projects in review and projects that need changes never appear publicly.
- Own view: every project, with its status. Each approved project has **Pin to profile** (a toggle with `aria-pressed`). When three are pinned, the next pin is refused with its reason, as text.
- Pinned projects appear first on the Overview and the Projects view.
- The Hide and Show-as-building controls were removed on 18 Nov 2026 (migration `20261118120000_drop_hidden_and_show_building`). Do not describe them as live.
- Empty states: "No projects yet." with a "Start a project" link on the own view.

### Activity

- The heatmap shows the last 12 weeks on the profile (`PROFILE_HEATMAP_WEEKS = 12`). The dashboard's own heatmap uses 52 weeks (`HEATMAP_WEEKS`). The 17 Nov look pass said 52; the code says 12.
- Columns are weeks, starting on Sunday, with seven cells each. Month labels sit above. A "Less to More" legend.
- The panel title shows the streak and the hours. The grid scrolls inside its card on a phone.
- Each cell is a button with its date and hours in its name. One cell is the tab stop, and arrow keys move by day and week.
- Nothing animates.

### Toolbelt tab

- Two groups. **Equipped**: confirmed tools this builder has equipped, each with a link to its Explore page (plain text if no longer public), "by {handle}" and the use note. **Used by**: the count of builders with a confirmed use, and their handles, up to 12, then "and {n} more".
- Pending uses are shown to the owner only, as "{n} of 2 slots in use". The public view never mentions pending uses.
- Empty states: "No tools equipped yet. Equip one from a project page." (own) and "Has not equipped any tools." (public). For Used by: "No one uses your tools yet." (own) and "No one has equipped this builder's tools yet." (public).

### Editing the handle and bio

- `ProfileEditDialog`: a native dialog, opened by Edit profile or by "Choose a handle". It is remounted each time.
- Fields: the handle and the bio. There is no person-level visibility switch.
- The hint for the handle reads: "3 to 24 characters. Use a to z, 0 to 9, _ and -. Start with a letter. Use a handle, not your real name. Do not add your school or where you live."
- Errors sit under the field and are linked with `aria-describedby`. The first error field takes focus on submit. The messages come from `lib/platform/profile.ts`.
- On success the dialog closes, the page refreshes, the status line reads "Profile saved.", and focus goes to the `h1`.
- Changing an existing handle changes the public address. The hint says so.

### Account menu

- `components/shell/PlatformAccountMenu.tsx` is a disclosure in the top bar. It lists the six links in `ACCOUNT_MENU` (`lib/platform/nav.ts`): Profile, Ledger, Notifications, Orders, Referrals and Settings.
- It is not an ARIA menu. Enter or Space opens it. Escape closes it and returns focus to the button. Tab moves through the links, and leaving the control closes it.

## The Toolbelt on a project page (owner)

`ToolbeltSection` sits on `projects/[id]`, after the stage band. It holds one box, headed "Toolbelt", with "{n} of 2 slots in use" on the right.

1. **Find a tool** (`ToolFinder`). An editable combobox with list autocomplete, in the page flow. It searches approved open-source projects from other builders. It never lists the viewer's own projects. Typing filters the list after a short debounce. Arrow keys move through the options with the focus kept in the input. Enter chooses the active option, or the only result. Escape closes the list, and a second Escape clears the input. Tab moves on without choosing. The list has a maximum height of 320 px with its own scroll. A status line reports "{n} tools match." or "No tools match. Clear the search."
2. **Save.** Each option has a Save star, a real button beside the option (not inside it). Alt+S saves the highlighted tool. Saved tools show in a "Saved tools" list under the slots, with an Equip button on each.
3. **The inline step** (`ToolStep`). Choosing a result opens a step under the finder. It shows a summary of the tool, a use note (required, 10 to 500 characters, with a counter), and Cancel and "Equip tool". Focus moves to the note when the step opens. Errors link to the note with `aria-describedby`.
4. **Slots.** Two rows in a list. A filled slot shows a status chip, the tool title, "by {handle}", the use note in full, and a Remove button. An empty slot is one line, "Slot {n} is free", with no button: the finder is the way in.
5. **Chips** are words, not colour alone. Pending (dashed border), Confirmed (solid border with a check glyph), Declined (solid border). A declined use does not count toward the two slots. It is listed under the slots so the owner can clear it. The declined text says the maker or a reviewer declined this use, and never which.
6. **Gate card**, four lines under "Before a use counts". Only "The project has 25 approved hours" can tick, with "{n} of 25 H" beside it. The other three read "Checked at review". A thin meter shows approved and pending hours. Under the list: "A reviewer confirms each use after you submit. Nothing here pays Ore."
7. **Provisional rewards note.** The planned numbers, tagged "Provisional", with "not paid yet". Equipping gives no Track XP.
8. **Closed.** When the project is submitted, in review or approved, there is no finder. A reason line reads "Equips are closed once a project is submitted. They open again if a reviewer asks for changes." The slots stay read only. Remove shows only on pending and declined uses.
9. **Full.** With two uses counted, there is no finder. The reason line reads "Both slots are in use. Remove one to equip another."
10. **Success.** The step closes, the new slot appears with a Pending chip, and the status reads "Equip sent. It stays Pending until a reviewer confirms it." Focus moves to the new slot's chip.
11. **Remove** opens a confirm dialog (`ConfirmDialog`), with Cancel first in focus. After success, focus goes to the finder if a slot is free, or else to the Toolbelt heading.
12. **Errors** appear in plain words: "Write at least 10 characters.", "Keep it to 500 characters.", "You can equip two tools in one project.", "You already equipped this tool.", "This tool is not available.", and "You cannot equip your own project." The blocked, hidden and not-open-source cases all read as "not available".

### Maker view: Toolbelt users

- On an approved project with a source address, a box lists the builders who equipped it: handle, status, the use note, and the equipping project's title (linked only when public).
- **Block** opens a confirm dialog: "Block {handle}?" with the text "They cannot equip any of your tools again. Their pending uses of your tools are declined. Confirmed uses stay. They are not told." After a block, the row reads "Blocked" in place, and focus moves to that row.
- Unblock is not built. The owner has not decided it.
- The list shows up to 100 rows, then "and {n} more". Banned builders' rows are hidden.

## Explore

- Card footer: "by {handle}", or "by a builder" with no handle. Open-source projects also show "Used by {n}", which counts confirmed uses only.
- Detail page: the Builder cell links to the profile and adds a Used by count. Source and demo links appear only when they are `https`. A "Tools in this project" box lists the confirmed tools.
- The placeholder reads "Find a project or a builder". The search matches title, description and handle.
- Banned people's projects and handles are left out of Explore, search, the tool finder and Used by.

## Accessibility

- One `h1` per page. Sections use `h2`, and the Toolbelt groups use `h3`.
- Filter rows are `nav` elements with names ("Project status", "Filter by track"). Lists are real lists.
- The Activity and Toolbelt tabs have arrow-key and Home and End support, with `?tab=` in the address.
- Status messages go to a polite live region that exists before it changes. Errors go to `role="alert"`.
- The finder is an ARIA 1.2 editable combobox. The Save star is outside the option, so there is no nested interactive content.
- After a dialog closes, focus goes to the opener if it still exists, or to the named target. Dialogs are native, so focus is contained and Escape works.
- Every control is at least 44 px tall. Disabled controls with a reason use `aria-disabled` and `aria-describedby`, not `disabled`, so the reason is still read.
- Chip and slot colours are borders and bars only, never text on a track colour.
- No email or display name for another builder, on any screen.
- No new motion. Actions swap state at once.

## Responsive

| Block | Desktop (900 px and up) | 560 to 899 px | 390 px and below |
|---|---|---|---|
| Identity | plate and text side by side | same | plate beside the handle, rest below |
| Pins | three across | three across from 720 px | one column |
| Projects grid | three across | two across | one across |
| Toolbelt groups | two columns | one column | one column |
| Toolbelt gate and note | two columns (gate 1fr, note 320 px) | one column | one column |
| Finder list | up to 320 px tall | same | up to 280 px tall, 44 px rows |

No horizontal scroll at 320, 390, 471, 700, 900 or 1440 px.

## Design read

A builder's service record on the core wall: plain, measured and factual. A profile is a field ID plate plus the work that has passed review.

- **Identity anchor 1:** the ID plate, a square paper plate with the handle's first letter.
- **Identity anchor 2:** the Toolbelt has exactly two slots. The rule (up to two) is the layout.
- **Counterfactual test:** a round avatar, a stat-card row and ARIA tabs would make this a generic profile page. The tabs here are filter links, not a tab widget. The Activity tab uses the tab pattern only where it helps the keyboard.
- **Named bans:** no gradients, glow or glass; no cards inside cards; no repeated equal-card grid beyond the project grid; no fake figures; no decorative bolts.

## Components and files

| Part | File |
|---|---|
| Profile page | `apps/landing/app/_components/platform/ProfileView.tsx` (`ProfileSections`, `ProfileBadges`, `ProfileProjects`, `ProfileToolbelt`) |
| Identity and handle | `apps/landing/app/_components/platform/ProfileIdentity.tsx`, `ProfileEditDialog.tsx` |
| Follow and Block | `apps/landing/app/_components/platform/BuilderRelation.tsx`, and `apps/landing/app/(platform)/dashboard/(shell)/builders/[handle]/actions.ts` |
| Activity | `apps/landing/app/_components/platform/ActivityHeatmap.tsx`, `apps/landing/lib/platform/activity.ts` |
| Pin control | `apps/landing/app/_components/platform/ProjectVisibilityControls.tsx` |
| Project page Toolbelt | `apps/landing/app/_components/platform/ToolbeltSection.tsx`, `ToolFinder.tsx`, `ToolStep.tsx`, `ToolbeltGate.tsx`, `ProjectResultRow.tsx`, `SaveButton.tsx` |
| Maker view | `apps/landing/app/_components/platform/ToolbeltUsers.tsx` |
| Confirm dialog | `apps/landing/app/_components/platform/ConfirmDialog.tsx` |
| Account menu | `apps/landing/components/shell/PlatformAccountMenu.tsx` |
| Pure rules | `apps/landing/lib/platform/profile.ts`, `profile-view.ts`, `toolbelt.ts`, `toolbelt-ui.ts`, `activity.ts` (each with a test file) |
| Styles | `apps/landing/app/_components/platform/profile.css`, `toolbelt.css` |
| Schema | `apps/landing/prisma/migrations/20261116120000_profile_and_toolbelt`, `20261118120000_drop_hidden_and_show_building` |

The earlier `EquipDialog.tsx`, `ProfilePins.tsx` and `page-head.css` references are gone from the tree. The equip dialog was replaced by the finder, and the pins are part of `ProfileProjects`.

## Still open

These are owner questions. Do not treat them as settled.

1. **Followers and Block on profiles.** The first spec had neither. The code has both. [owner: confirm]
2. **Ore balance on a public profile.** The code shows the confirmed balance to everyone. The first spec said no Ore figure on these screens. [owner: confirm]
3. **Track levels on the Overview.** The code shows them to everyone, from real approved hours. The top track in the identity is still hidden on the public view. [owner: confirm]
4. **Handle rename.** Changing a handle changes the public address, and there is no redirect from the old address. [owner: confirm]
5. **Unblock.** The maker can block but not unblock. Unblock is also missing for a blocked builder on the profile (the code offers it there). [owner: confirm the maker-side Unblock]
6. **Handle before submit or Explore.** Should a handle be required first? Without one the builder shows as "a builder".
7. **Maker list.** The maker list stops at 100 rows with no pagination.
8. **Source and demo addresses.** They are set in Edit project, not in the New project dialog. [owner: confirm this stays]
