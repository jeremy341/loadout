# Era points and Expeditions data honesty

**Status:** scoped implementation brief, 8 December 2026. This change wires approved project hours to the current Era display and closes sample Expeditions in production. It does not edit public Docs, change database schema, or add Era advancement controls.

## Design read

Reading this as a signed-in Community progress view for builders and a read-only status view for reviewers, using LOADOUT's existing Field Zine language and evidence-first labels. Keep the existing 28-cell Era meter as the visual anchor; make the source and status of each number explicit.

## Direction and design system

- **Direction:** industrial field manual within the locked Field Zine product UI.
- **Design system:** follow .ulpi/design/DESIGN.md, docs/design/system/design-system.md, docs/design/system/ui-theme.md, .ulpi/design/community-era-poster.md, .ulpi/design/workbench-discover.md, and .ulpi/design/participant-release-data.md.
- **DFII:** impact 3, context fit 5, feasibility 5, performance safety 5, consistency risk 1; score 17.
- Keep existing sheets, type roles, 28-cell meter, page order, breakpoints, and motion. Add no colors, fonts, icons, illustrations, animations, or layout families.
- Use the existing Callout, EmptyState, Status, and progressbar patterns. No decorative dashboard framing or unlabelled preview figures.

## Product and data truth

- The Prisma schema has no current Era record with a name, start time, and target. CommunityGoal rows are staff-written bars without an Era start time; reviewer VaultLevel rows are a separate sample list. Do not treat either as the live Era.
- Read the live Era from LOADOUT_ERA_NAME, LOADOUT_ERA_STARTED_AT (ISO date), and LOADOUT_ERA_TARGET_POINTS. If any value is absent or invalid, there is no configured live Era. The environment target is always labelled Provisional.
- Read only final approved projects, using the same project approved-minute source as participant progress, their final status-change time, track, and owner's current ban state. Do not add tables or migrations. Count approvals from the configured start through the current time; exclude banned people from the current Era. A closed window includes its closing total, including people banned later.
- Current Project rows do not store a separate Era-project marker. For this task, use the approved project-hour rows supplied by the owner instruction and record that storage gap in the handoff.
- Reaching the target shows Ready to advance. No action, timer, or automatic Era transition is introduced.
- Expeditions missions and rewards remain sample fixtures. They are visible only outside production or when NEXT_PUBLIC_LOADOUT_SAMPLE_PREVIEW=1, with a visible Sample preview label. Otherwise list and direct detail routes show only “Expeditions are not open yet.”

## Flows and states

### Community: This Era

A signed-in builder opens Community and reads the current shared total, progress, their own contribution, and the latest contributing projects. The page remains read-only.

- **Configured Era, below target:** show name, computed points, target with Provisional label, and points remaining.
- **Configured Era, target reached:** show Ready to advance and state that the owner advances when they choose.
- **Configured Era, no approved rows:** show zero points and an empty latest-contributions line.
- **No Era configured in production:** show “Coming soon. There is no live Era yet.” Do not show fixture points or a target.
- **No live Era in sample preview:** keep the existing Sample preview callout and fixture values.
- **Database error:** preserve the route's existing error boundary and retry behavior on navigation.

### Reviewer: Community Goals

The Era summary is read-only. When configured, show the same calculated total and Provisional target; when unconfigured, say “No live Era yet” without a progress figure. In sample preview, label the fixture summary. Existing VaultLevel editing behavior below the summary is outside this change.

### Expeditions

- **Sample preview enabled:** keep the current list and detail content and place a visible Sample preview label on both surfaces.
- **Production preview disabled:** skip progress reads; list and direct detail routes show “Expeditions are not open yet.” with no mission counts, reward values, or progress. Project Toolbelt actions must not reveal or mutate sample missions in this state.
- Query filters and fixture details keep their existing behavior while preview is enabled.

## Components and accessibility

- Reuse the current Era hero and side sheet. Keep the points in text, preserve the progressbar's accessible name and value text, and identify the target as Provisional in visible copy.
- Keep existing sample labeling visible to sighted users. EmptyState copy remains plain text and needs no live announcement.
- Keep the current responsive layouts and keyboard order. No new controls or focus transitions are added.
- Use existing semantic text and Field Zine tokens in both themes. New copy does not rely on color or motion to convey state.
- No motion or new assets are part of this data and state change.

## Design preflight

- Identity lock: existing Field Zine and reviewer tokens only; no new visual values.
- Anti-slop: no new cards, decorative counters, fake-precise values, or invented production figures.
- State coverage: configured, unconfigured, empty, ready, sample preview, and direct-detail production states are specified.
- Accessibility: text carries the point and target values; progress is named and spoken through its progressbar text; existing focus, reduced-motion, and responsive rules remain.
- Self-critique (0–4): distinctiveness 3, hierarchy 4, consistency 4, accessibility 3, state coverage 4, copy 4, restraint 4, motion 4. Total 30/32; no axis is 2 or lower.

## Acceptance and handoff

- The participant and reviewer displays use the same live calculation and honest unconfigured state.
- The configured target is visibly Provisional. Reaching it never advances the Era automatically.
- Production Expeditions list, detail, and project Toolbelt surfaces reveal no fixture numbers or progress unless the explicit preview flag is enabled; every enabled fixture surface says Sample preview.
- Add focused pure-calculation, configuration, reader, and preview-gate tests.
- Implementation target: the assigned Next.js App Router implementation task. Preserve the current design system; implement this scoped data and state specification without redesigning components.
