# Hackatime Lapse evidence

**Status:** Scoped implementation brief, 8 Dec 2026. This brief updates the builder and reviewer evidence surfaces only; ship-gate policy remains owned elsewhere.
**Binds to:** [`DESIGN.md`](DESIGN.md), the [Field Zine theme](../../docs/design/system/ui-theme.md), the [design system](../../docs/design/system/design-system.md), [`lapse-recording-gate.md`](lapse-recording-gate.md), and [`reviewer-evidence-real-data.md`](reviewer-evidence-real-data.md).
**Surfaces:** the journal writer and project Lapse panel; reviewer project and review details.
**Audience:** Hardware builders and authorized reviewers.

## Design read

Keep the participant side in LOADOUT's industrial field-manual language and the reviewer side in its existing compact Pixl-derived evidence layout. The visual bet is provenance: every recording is labelled as an automatic Hackatime recording or a pasted journal fallback. This is a focused data seam, not a new layout or visual identity.

**Direction:** evidence-first field manual. DFII: impact 2, fit 5, feasibility 5, performance 5, consistency risk 1; score 11. The counterfactual test is passed by the Field Zine controls on the builder surface and the reviewer desk's compact evidence labels and direct playback controls.

## User flow and states

1. A Hardware builder writes a journal entry. Its Lapse URL field is optional and is described as a fallback. Once Hackatime is connected, recordings from linked Hackatime projects are looked up for reviewers automatically.
2. The builder may paste a validated HTTPS Lapse URL only when an automatic recording is not showing up. The existing configured-host validation and reviewer-only visibility remain in force.
3. An authorized reviewer opens project or review details. For each real LOADOUT project, the server reads linked Hackatime mappings and fetches Lapse timelapses only while Hackatime is fully enabled and a consented link exists.
4. The reviewer sees automatic recordings labelled as Hackatime-linked, with duration and inline playback using the thumbnail when available. Pasted journal URLs remain clearly labelled as fallback links.
5. With no live Hackatime connection, no Lapse API request is made. Stored pasted links remain visible. With no recordings, show a plain empty state. A Lapse API failure returns no automatic recordings and logs only a fixed failure code.
6. Sample reviewer projects keep their existing sample behavior and never trigger a live Lapse lookup.

## Components and interactions

- `JournalWriter`: label the field `Lapse recording link (optional)`. Use the supplied hint: `Recordings from your Hackatime projects reach reviewers automatically once Hackatime is connected. Paste a link here only if a recording is not showing up.` Keep the URL validation and do not require a value to save an entry.
- `LapsePanel` on the builder project page: describe pasted links as optional fallbacks; keep edit/remove ownership checks. Clearing the field removes its saved URL.
- Reviewer Lapse panel: title the area `Lapses to watch`. Label each item `Hackatime recording` or `Journal fallback link`. Use native video controls, `preload="none"`, a thumbnail poster and no autoplay. A thumbnail-only result uses descriptive alternative text. Pasted links remain plain external links.
- Do not send Hackatime OAuth tokens to the Lapse API. Do not expose Lapse recordings in builder review payloads, public project pages, profiles, or exports.
- No changes to ship-gate policy, journal cadence, or reviewer access.

## Responsive and accessibility constraints

- Preserve existing Field Zine and reviewer desk components and tokens. Keep the form in document flow and allow long project names and URLs to wrap on narrow screens.
- Preserve programmatic labels, inline validation, visible focus, and keyboard navigation. Video controls must remain native and keyboard-operable. No autoplay, new motion, icons, colors, or assets.
- Keep image requests from disclosing the review page referrer. Do not add a page-level horizontal scroll.

## Acceptance criteria

- A Hardware journal entry saves with an empty Lapse field and still validates any pasted URL.
- Reviewers see automatically fetched timelapses beside Hackatime evidence for real projects with enabled, consented Hackatime mappings, plus stored fallback URLs.
- Feature-off, unconfigured, unlinked, unmapped, and sample cases make no external Lapse request.
- Lookup uses a short timeout, rejects redirects, accepts an injected fetch in tests, and logs no credentials or raw response text.
- The exported `countLapseRecordings(project)` helper counts valid pasted and automatically fetched recordings, returning `undefined` if no live source is available and no pasted recording is stored.
