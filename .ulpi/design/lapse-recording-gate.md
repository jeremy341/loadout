# Lapse recording gate

Status: implementation brief, 8 December 2026.

## Surface and goal

On a builder's Hardware project, make it possible to attach or remove a Lapse recording from a journal entry, and make the required evidence clear before shipping. Reviewers can open submitted links from the journal evidence list. Public project pages, profiles, API responses, exports to other people, and bot payloads must not contain the URL.

## Product rules

- Hardware ships need at least one valid Lapse URL on a journal entry. Software tracks do not.
- The plan requires a journal entry at least once per eight hours, but does not state a Lapse recording cadence. Use one valid recording per Hardware project until that policy is clarified.
- Lapse links are private evidence. The participant who manages an entry can see its URL; reviewers can see submitted URLs; public viewers and other participants cannot.
- `LOADOUT_LAPSE_HOSTS` is a comma-separated hostname allowlist. While it is empty, accept HTTPS URLs as unverified and label them for manual review. The owner still needs to confirm the official host list.
- Do not change eligibility, track assignment, or other ship policy.

## Design read and system

Keep the participant interface inside LOADOUT's industrial field-manual design system. Use its existing `Field`, `Input`, `Button`, panel, type, spacing, and state tokens. This is a focused evidence form, not a project-page redesign. Do not add motion, illustrations, or new colors.

The reviewer surface keeps its existing review-desk styling. Show a safe URL as ordinary link text with `target="_blank"` and `rel="noopener noreferrer"`; never embed or preview the recording.

## Flow and states

- Loading: announce that recording links are loading.
- No journal entries: explain that a Lapse recording attaches to a journal entry and link to create one.
- Entry without a link: show a labelled URL field, save action, inline validation error, and saved status.
- Entry with a link: show the saved URL, an edit field, and a remove action.
- Host list empty: explain that the HTTPS URL is accepted but its host is not verified yet.
- Locked project or reviewed entry: display the link read-only and disable editing/removal.
- Reviewer evidence: show the link only for valid URLs; mark unverified hosts so reviewers know to check them manually.
- Failure to load or save: show a plain retryable error without hiding existing evidence.

## Responsive and accessibility requirements

- Keep the form in normal document flow and let fields and actions stack on narrow viewports.
- Use the shared labelled field so hints and errors are programmatically connected. Preserve visible keyboard focus and the existing minimum control sizes.
- Announce loading and save outcomes with status text. Validation errors stay beside the URL field.
- Reviewer links remain readable and wrap at narrow widths. Do not use an iframe, card preview, or automatic embed.

## Acceptance criteria

- Owners can add, edit, and remove a validated URL on their own journal entries while editing is allowed.
- Invalid schemes, userinfo, overlong URLs, and configured-host mismatches are rejected. An empty host list accepts HTTPS and marks it unverified.
- The Hardware ship gate fails without a valid recording and passes with one. Software ships remain unaffected.
- Only reviewers receive links through review data. Builder review payloads and public serializers omit nested Lapse URLs.
- The changed form remains keyboard operable and fits a 390px viewport without horizontal scrolling.
