# Project pages: titled workbench panels

Status: owner-requested layout pass, 29 Nov 2026. This brief covers the coordinated owner project page, journal, ship/privacy, public project and collaborator workstreams. It extends `.ulpi/design/DESIGN.md` and the current design system; it does not replace them.

## Design read

Reading this as an operational project workbench for technical builders, in LOADOUT's industrial field-manual language. The page should read as a sequence of named work areas: a clear project header, an overview, then the active project section. The reference at `references/stasis` contributes layout ideas only: a compact project identity area, deliberate section hierarchy, and content grouped by task. Do not copy its colours, fonts, artwork, copy, or product behavior.

The owner explicitly requests titled boxes on project pages. This is a page-specific exception to the design system's general preference for dividers over boxes. Use the shared `Panel` primitive, hard edges, and existing `--pf-*` tokens. Keep the current dark theme and warm off-white light theme. Use the platform type roles; the pixel face is reserved for headings. Do not add palette values, fonts, shadows, rounded corners, decorative art, or motion.

## Users and task

The owner is a builder returning to their project to understand its current state, check progress, see what is needed next, and continue work. The visitor view presents the same public project and its evidence without owner-only controls. The page must keep existing server data, privacy boundaries, routes, and actions.

## Areas and ownership

### A. Owner project frame and overview

Owned files: `apps/landing/app/(platform)/dashboard/(shell)/projects/[id]/page.tsx`, `apps/landing/app/_components/platform/ProjectTabs.tsx`, and CSS used only by those files.

- Put the project title in the page's single `h1` and the header Panel title bar. Keep track and status words, owner identity, journal count, and start time easy to scan in its body. Keep the optional cover and existing cover controls in this Panel. Keep the existing owner actions in the title bar/action area.
- Present the overview as sibling Panels, not a Panel wrapped around more Panels: description, project facts, links, stage/progress, track level, ship-requirement summary, collaborator summary, and one next-step callout. Preserve existing data labels and do not invent progress, requirements, or collaborator details. Link summaries to the existing tabs where useful.
- Put the text tab row in its own titled Panel. Keep the current tab keys, keyboard behavior, URL behavior, default tab, and owner actions. Render tab-body components inside titled Panels at the page boundary; their owning workstreams can remove duplicate outer headings and preserve their inner content.
- Use a responsive overview grid: one column at 320, 390, and 700px; two balanced columns when the available page width supports them at 900 and 1440px. Let long titles, URLs, handles, and button labels wrap. Wide progress content may span the grid.

### B. Journal

Owned files: `ProjectJournal`, `JournalEntryCard`, `JournalWriter`, `JournalMarkdown`, `ProjectTimeline`, `ActivityHeatmap`, and `DeleteJournalEntry` in `apps/landing/app/_components/platform/`.

- The journal tab's timeline, entry content, activity view, and empty or locked messages stay in the Journal Panel provided by the owner page. Use separate Panels only for independently titled journal areas; do not nest repeated card frames.
- Preserve entry order, hours, edit/delete rules, attachments, Markdown safety, heatmap behavior, locked states, and all current routes.

### C. Ship, privacy, public project, cover, comments, and collaborator pieces

Owned files: `ShipPanel`, `PrivacySection`, `CoverUpload`, `ProjectComments`, `CommentForm`, `PublicProject`, and collaborator components in `apps/landing/app/_components/platform/` (including the project route's `ProjectComments` file where it lives).

- Keep the public project view read-only for visitors and preserve owner-only actions and current public visibility rules. Give the public header, facts, links, Toolbelt, Journal, and comments clear titled Panel boundaries. Preserve draft notices and the no-Ore visitor rule.
- In the owner Ship view, use the outer Panels supplied by the page for progress, requirements, Lapse, and hardware funding. Privacy controls, cover upload, comments, and collaborator summary/editing remain in their existing flows and keep their current permission boundaries.
- Do not put one Panel inside another Panel. A page-level Panel supplies the section title; a child component supplies only the section's content or properly nested subheadings.

## States and interaction

- Loading, not-found, empty, draft, active, submitted, changes-requested, approved/locked, hardware, software, no-cover, and existing upload-disabled states keep their current meaning and actions.
- Tab selection remains keyboard-operable with Left/Right, Home, and End. Focus stays visible and is not hidden by sticky UI. Existing query-string and direct-link behavior stays intact.
- Keep the creation success notice, requirement messages, and other existing state copy. Any callout is labelled in words as well as by tone.
- No new edit, privacy, submission, comment, or collaborator permissions are introduced.

## Responsive and accessibility constraints

- Review 320, 390, 700, 900, and 1440px. No horizontal page scroll, clipped headings, overlapping controls, or undersized touch targets. Existing controls keep their 44px target convention.
- Use semantic sections and heading order: one page `h1`, Panel titles at the correct heading level, and no duplicate visible title for a Panel and its body component.
- Keep link text and external destinations identifiable, preserve form labels and error announcements, and keep visible focus in both themes and forced-colour mode. Do not remove reduced-motion behavior.
- Run axe on the owner project page in dark and light at 390 and 1440px. Record any unrelated page-level finding separately; do not mask it in tests.

## Acceptance criteria

1. Every distinct project area is a shared `Panel` with its own title bar. Overview panels are siblings with consistent spacing; there are no nested card frames.
2. The title, track, status, cover, and owner actions remain clear in one header Panel. Description, facts, links, progress, level, requirements, collaborator summary, and next step are individually findable in Overview.
3. The tab row is a titled Panel; tab keys, order, default, keyboard interaction, direct URLs, and existing actions keep working.
4. All three workstreams keep their assigned file boundaries and existing product behavior. Visitor and owner controls remain correctly separated.
5. Dark and light themes use only existing tokens and work at 320, 390, 700, 900, and 1440px.
6. Existing project-page Playwright specs pass. Add axe coverage for dark/light at 390 and 1440px. `bunx tsc --noEmit`, `bun run lint` (zero errors), and `bun run design-debt` pass.

## Build handoff

Implement within the three ownership areas above, using `apps/landing/components/ui/Panel.tsx` without changing its API unless a compatible optional prop is required. The owner has already split these workstreams; this brief is their shared visual and behavior contract. Keep all changes scoped to the named project pages, their isolated styles, this brief, the design index, and the requested short design-system revision note.
