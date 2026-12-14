# Participant privacy notice draft — pilot review

**Internal draft for owner and privacy/legal review. Not approved participant copy.** LOADOUT is still staging work. This document describes the planned pilot data flows and current implementation evidence; it does not make legal conclusions or authorize collection.

## Data inventory

Retention is deliberately unresolved in every row. Each period needs an owner decision before a real pilot.

| Data | Source and purpose | Who can see or receive it | Retention |
| --- | --- | --- | --- |
| Hack Club Auth identity: HCA ID, display name, verification status, and profile image URL when available | Returned by Hack Club Auth during sign-in. Used to bind the LOADOUT account, display the account name and determine the stored verification state used by the admission gate. | The participant sees their own account identity. The sign-in service processes it. Authorized LOADOUT operators may need account and verification details; the exact staff view must be confirmed. | **OWNER TO DECIDE** |
| Email address | Primary email returned by Hack Club Auth. Used for account binding, sign-in, account communication, and, if configured, matching the pilot cohort list. | The participant sees their own email. It is not shown on public profiles. Authorized operators may use it for account support and cohort administration. | **OWNER TO DECIDE** |
| Slack ID | Returned by Hack Club Auth. Current code may use it for profile-image lookup and approved Slack-related integration. | The raw ID is not shown to other builders by the current participant-facing profile flow. Any staff or integration access must be confirmed before pilot collection. | **OWNER TO DECIDE** |
| Session and sign-in security records | LOADOUT stores a hash of the session token and short-lived hashes for the HCA state and browser nonce. Used to keep sign-in sessions and callbacks bounded and replay-resistant. | Server-side authentication code only; raw session and nonce values are held in browser cookies or transient request handling. | **OWNER TO DECIDE** |
| Hackatime time data | If an account is linked and synced: Hackatime project names, project totals, daily dates and seconds. Used to show tracked work and support journal and review workflows. Linking uses Hackatime OAuth: the repository has the consent, start and callback routes, and the link stores an encrypted access token and refresh token. Hackatime linking is not live yet, so no participant data is collected this way today. Unlinking deletes the link, tokens, project rows and hours; account erasure does the same and revokes the grant upstream when a revocation endpoint is configured. | The participant and authorized reviewers need access to the participant's work records. Any public progress display and any provider-side access need an owner decision. | **OWNER TO DECIDE** |
| Profile and project content | Participant handle, bio, project title, description, track, repository/demo links, and project media. Used to maintain the participant profile, project record and review page. | The current product plan describes project pages and journals as public by default. Participants, public visitors and reviewers may therefore see public project fields; exact field-by-field visibility and exceptions need confirmation. | **OWNER TO DECIDE** |
| Journal entries and attachments | Entry date, project, assigned tracked time, written work notes, optional links and photos, and (for Hardware) Lapse URL or evidence. Used to explain project progress and support review of claimed work. | The current plan says public journals by default; reviewers can see submissions. Lapse recordings are reviewer-only, and individual attachments may have a reviewer-only setting. Confirm the shipped defaults and all attachment access before pilot use. | **OWNER TO DECIDE** |
| Reviewer records and notes | Review status, decisions, reasons, clarification requests, time decisions and internal notes. Used to review ships and journals, explain participant-facing outcomes, and keep an audit trail. | Reviewers and authorized staff can see internal notes. Participants may see selected decisions, reasons and requests for changes. The owner must define which note fields are internal and which are shown to participants. | **OWNER TO DECIDE** |
| Order and delivery address | Recipient and delivery address details, only if a real ordering flow requests them. Used to dispatch an approved pilot order. Ordering and fulfillment are not live-confirmed in the current staging posture. | The participant, the named fulfillment staff, and any shipping service that must receive the address to deliver an order. Confirm the recipient list and address handoff before enabling orders. | **OWNER TO DECIDE** |

### Birthday data minimization

The HCA identity parser now discards any birthday field, and account binding does not write a birthday. The schema column remains because this task does not change schema. Any birthday already stored before this change is not erased by it; **OWNER TO DECIDE** whether to locate and remove existing values and when backups containing them expire.

## Admission and age contract

The product plan describes LOADOUT for ages 13–18 inclusive and requires Hack Club teen verification before joining. The code uses the stored HCA verification_status claim and an optional pilot email allow-list when LOADOUT_ADMISSION_REQUIRED=true. The meaning and freshness of the HCA claim, and whether it is sufficient for the 13–18 rule, remain **OWNER TO CONFIRM WITH HACK CLUB**. The cohort list is an operational gate, not evidence of consent.

The gate is off by default for staging. The owner must set it to true and review any cohort list before a real pilot. Sign-in still creates an account and session before admission is checked; this gate prevents participant writes, not pre-sign-in collection.

## Consent question for ages 13–18

**OWNER/LEGAL TO DECIDE:** Before collecting pilot data from participants aged 13–18, what notice and consent process is required, including whether a parent or guardian has any role? This draft does not determine legal requirements and does not claim that any particular consent step is sufficient.

## Owner decisions still open

- Confirm what Hack Club Auth's verified status establishes, how long it remains current, and how age-out is handled.
- Approve the exact participant cohort and who can change its allow-list.
- Confirm whether Hackatime linking and time sync will be enabled for the pilot, and which progress fields can be public.
- Approve project, journal, attachment, reviewer-note and Slack-ID visibility field by field.
- Set retention and deletion periods for every row above, including backups and provider copies.
- Confirm whether the order flow will collect an address, which fulfillment recipients receive it, and how it is removed.
- Resolve the 13–18 notice and consent question with the organization's privacy/legal decision-maker.
