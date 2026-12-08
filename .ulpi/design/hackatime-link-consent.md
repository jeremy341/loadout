# Hackatime link and project mapping

**Surface:** Participant project wizard, Links step.  
**Status:** Scoped implementation brief, 8 December 2026. Extends the approved wizard and current participant design system; it does not change the visual identity.

## Design read

Keep the existing field-manual wizard: short, factual copy on the current paper surface, with the established platform type, colors, controls, spacing and focus treatment. The consent information must be easy to scan before a builder starts the external authorization flow.

## User flow

1. The Links step shows an honest disabled or not-configured placeholder until `HACKATIME_LINK_ENABLED` and the provider configuration are complete.
2. When configured and unlinked, the builder sees the data-use disclosure and must check consent before Connect becomes available. Connect creates a short-lived, single-use authorization attempt and redirects to the configured provider. No project or time data is fetched before consent.
3. After the provider returns, LOADOUT exchanges the code on the server, verifies the account through the configured user-info endpoint, stores the consent version and timestamp with the link, then reads project names and time spans.
4. A linked builder sees their real Hackatime projects, coding time, and any current LOADOUT mapping. Selecting projects in this new-project wizard maps them to the new LOADOUT project when it is created.
5. Refresh is rate-limited. Relinking to a different account repeats consent and replaces the old account data. Unlink removes the stored tokens, link, project rows, mappings, consent, and time rows.

## Consent copy and states

The disclosure says LOADOUT reads Hackatime project names and daily time spans for the most recent 120 days. The displayed hours are summed from those spans; totals in the project-list response are not stored. Previously synced time outside that window remains until unlink. Reviewers can see the linked projects and tracked time while checking submitted work. LOADOUT uses this data to match tracked work to a project and help reviewers check it. Unlink is available in this panel and removes the LOADOUT copy and stops scheduled sync.

Required states: disabled, incomplete provider configuration, unlinked with consent unchecked, consent checked, redirecting, linked with projects, linked with no projects, refreshing, refresh throttled, provider/API failure, relinking, and unlinking. If the feature is off while stored data exists, keep the not-connected placeholder and allow unlink to remove that data. Errors use short fixed messages; provider response bodies and credentials are never shown.

## Components and responsive behavior

- Extend `HackatimeProjects` inside the existing Links step in both the step wizard and compact wizard; do not introduce a nested form.
- Use native checkboxes and existing `Button`, `Callout` and typography primitives. Keep each action at least 44px tall and use the existing focus-visible rule.
- Keep the project list in its existing bounded scroll area. It is two columns at wider sizes and one column on phones. Long project names wrap or truncate without horizontal page scroll.
- Use a polite status region for refresh and mapping results. Do not add decorative motion or new assets.

## Acceptance

- The feature-off and incomplete-configuration states clearly say Hackatime is not connected and show no projects or time.
- Consent is visible before Connect and must be accepted before the authorization route can start.
- Only a verified provider account can become linked; there is no user-ID entry field.
- A linked account shows fetched project names and times; mapping a selection to a newly created LOADOUT project is persisted.
- Refresh, relink, unlink, failure and throttle states are understandable with keyboard and screen-reader access.
- Both themes use only existing tokens and controls; no new color, font, or motion rule is introduced.
