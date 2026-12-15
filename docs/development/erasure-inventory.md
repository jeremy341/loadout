# Account erasure inventory

**Internal implementation inventory, 8 Dec 2026; rows for ten further models added 13 Dec 2026.** This describes the current `apps/landing` schema and platform stores and the provisional completion behavior. It is not an approved retention schedule. The executor stays disabled unless `LOADOUT_ERASURE_JOB_ENABLED=1`; the request grace period defaults to 14 days and can be set with `LOADOUT_ERASURE_GRACE_DAYS` (`erasureGraceDays` in `lib/platform/privacy.ts`, which the Settings page also reads). While the executor is disabled, the Settings page shows a request as "requested", not "scheduled", and says nothing is removed yet. Updated 14 Dec 2026 for Hackatime tokens and the request copy.

The schema requires a `Person` row for ledger, order, and fulfiller foreign keys. Completion therefore keeps the same internal ID as a pseudonymous tombstone, clears identity fields, disables access, and uses that row for retained accounting and moderation references. No new identity mapping is used. The foreign keys from `LedgerEntry`, `ShopOrder`, `RequisitionUse` and `Fulfiller` to `Person`, and from `FulfillmentCommitment` to `Fulfiller`, are `ON DELETE RESTRICT` (migration `20261214130000_keep_accounting_rows_on_person_delete`), so a hard delete of the `Person` is refused instead of removing that history.

## Database tables

| Table | Completion action | Why and retention |
| --- | --- | --- |
| `Person` | Keep as an access-disabled tombstone. Replace email with a random `.invalid` address and display name with `Deleted account`; clear handle, bio, avatar, Hack Club Auth ID, birthday, verification fields, Slack ID, ban fields, and public stats setting. Reset `createdAt` to completion time. | The stable ID is needed by retained ledger, order, fulfiller, and audit history. **Tombstone retention: OWNER TO DECIDE.** |
| `Session` | Delete all rows for the person, invalidating browser and impersonated sessions. | Credentials must stop working at completion. The browser cookie may remain until its normal expiry, but its database token is gone. **Backup retention: OWNER TO DECIDE.** |
| `RoleGrant` | Delete all grants. | Remove staff and participant permissions from the tombstone. **Backup retention: OWNER TO DECIDE.** |
| `ApiKey` | Keys are revoked when the request is made, then their rows and hashes are deleted at completion. | Revocation prevents use during the grace period; deletion removes the stored digest and key metadata. **Backup retention: OWNER TO DECIDE.** |
| `Impersonation` | Delete rows where the person is actor or subject. | Revoke impersonation token hashes and preserve no active delegation. **Backup retention: OWNER TO DECIDE.** |
| `HackatimeLink` | Delete the local link, including the encrypted access and refresh tokens it holds (`accessTokenEncrypted`, `refreshTokenEncrypted`, from migration `20261208110000_hackatime_oauth_link`). After the erasure commits, the tokens read in the same transaction are revoked upstream at `HACKATIME_OAUTH_REVOKE_URL` (RFC 7009), best effort, only while the Hackatime link is configured and that endpoint is set. | Hackatime OAuth linking is not live yet. When it goes live, erasure must not leave a usable grant: the only stored copy of the tokens is deleted, and the grant is revoked upstream when the provider offers a revocation endpoint. A failed revoke does not undo the erasure. **Upstream retention: OWNER TO DECIDE.** |
| `HackatimeProject` | Delete per-person project mappings and totals. | These are linked to the account and can reveal tracked work. **Backup retention: OWNER TO DECIDE.** |
| `HoursDay` | Delete per-person daily tracked time. | These records are linked to the account. **Backup retention: OWNER TO DECIDE.** |
| `Project` | Delete projects owned by the person. | Removes the account's submitted and draft project content. **Backup retention: OWNER TO DECIDE.** |
| `JournalEntry` | Delete entries authored by the person; owned-project entries also cascade with `Project`. | Removes personal journal text, hours, review details, and lapse links. **Backup retention: OWNER TO DECIDE.** |
| `JournalMedia` | Delete associated rows after attempting physical-file deletion through `media-store.removeImage`. A failed deletion aborts the transaction and leaves the request due for a later retry. | Files are currently local under `.uploads` or `LOADOUT_UPLOAD_DIR`; missing files are already treated as removed. Only files with a current media row can be discovered. **Backup, orphan-file, and future object-store retention: OWNER TO DECIDE.** |
| `ToolbeltUse` | Delete as a child of an erased project or tool project. | Project-linked builder notes and decisions can identify the erased account. **Backup retention: OWNER TO DECIDE.** |
| `ProjectExpedition` | Delete as a child of an erased project. | Removes project-linked participation history. **Backup retention: OWNER TO DECIDE.** |
| `FraudCheck` | Delete as a child of an erased project. | Removes project-linked checks and reviewer summaries. **Backup retention: OWNER TO DECIDE.** |
| `ProjectBookmark` | Delete rows made by the person. | Personal saved-project activity. **Backup retention: OWNER TO DECIDE.** |
| `ProjectKudos` | Delete rows made by the person. | Personal reaction history. **Backup retention: OWNER TO DECIDE.** |
| `ProjectCollaborator` | Delete the person's memberships; rows on owned projects cascade with the project. | Removes account-linked collaboration and invitation state. **Backup retention: OWNER TO DECIDE.** |
| `ProjectComment` | Delete comments authored by the person; comments on owned projects cascade. | Removes personal text from public project pages. **Backup retention: OWNER TO DECIDE.** |
| `ToolbeltBlock` | Delete rows where the person is maker or blocked account. | Personal block relationships. **Backup retention: OWNER TO DECIDE.** |
| `Block` | Delete rows where the person is blocker or blocked account. | Personal block relationships. **Backup retention: OWNER TO DECIDE.** |
| `Follow` | Delete rows where the person follows or is followed. | Personal social graph. **Backup retention: OWNER TO DECIDE.** |
| `Idea` | Delete ideas authored by the person; their votes and applications cascade. | Removes personal idea content and linked participation. **Backup retention: OWNER TO DECIDE.** |
| `IdeaVote` | Delete rows made by the person. | Personal voting history. **Backup retention: OWNER TO DECIDE.** |
| `IdeaCollabApplication` | Delete applications made by the person. | Removes application text and status tied to the account. **Backup retention: OWNER TO DECIDE.** |
| `Referral` | Delete rows where the person is referrer or referred. | Removes personal referral edges. **Backup retention: OWNER TO DECIDE.** |
| `PollVote` | Delete votes made by the person; the poll itself remains. | Removes the account's individual choice. **Backup retention: OWNER TO DECIDE.** |
| `EventRsvp` | Delete the person's RSVP; the event remains. | Removes attendance linked to the account. **Backup retention: OWNER TO DECIDE.** |
| `Notification` | Delete notifications addressed to the person. | Clears personal messages and destinations. **Backup retention: OWNER TO DECIDE.** |
| `NotificationPref` | Delete the person's preferences. | Removes account-specific notification choices. **Backup retention: OWNER TO DECIDE.** |
| `FormSubmission` | Delete submissions whose `personId` matches, including their JSON payload. | Payload fields may contain arbitrary personal data. Anonymous submissions with no person link cannot be reliably attributed. **Unlinked submission retention: OWNER TO DECIDE.** |
| `RateLimitHit` | Delete the person's export counter, counters for their API-key IDs, and their Slack DM recipient counter. Keep unrelated global and IP counters. | Account-linked limiter keys are removed with their account; IP-only buckets have no account link and the current cleanup removes expired windows after one day. **IP retention: OWNER TO DECIDE.** |
| `AuditEvent` | Retain action and timestamp. For rows naming the person or Slack ID, one of their API keys, projects, journals, ideas, orders, reports, or tickets, replace actor/target with fixed system values, replace reason with generic text, and clear before/after JSON. A separate completion event contains no person or request ID. | Preserve that an action occurred without retaining user-entered reasons, payloads, or identifiers. The current cleanup code removes audit events after 365 days; that period is **OWNER TO DECIDE**. |
| `ErasureRequest` | Keep the request and its dates; set all open requests for the person to `done` and set `completedAt`. The `personId` points only to the tombstone. | Provides an idempotency and completion record. **Retention: OWNER TO DECIDE.** |
| `LedgerEntry` | Preserve amount, status, kind, timestamps, and tombstone reference. Replace reason with `Account erased`; clear project reference. | Accounting rows must not be deleted. **Accounting retention: OWNER TO DECIDE.** |
| `ShopOrder` | Preserve order number, amount, status, and tombstone reference. Clear region, tracking number, carrier, supplier, and `shippedById`. | Needed for accounting and order reconciliation; delivery details can identify a participant. **Order retention: OWNER TO DECIDE.** |
| `ShopOrderLine` | Preserve product, option, quantity, and unit amount with its order. | Needed to explain the retained order total. **Order retention: OWNER TO DECIDE.** |
| `OrderStatusEvent` | Preserve status and time; clear `actorId` when it names the person. | Keeps the order's accounting and fulfillment timeline without the erased actor reference. **Order retention: OWNER TO DECIDE.** |
| `CustomOrder` | Preserve status, amounts, dates and tombstone reference. Clear the item name, supplier link, specifications, technical use, project link and country. | The request is participant-entered; the order itself is an accounting record. **Order retention: OWNER TO DECIDE.** |
| `CustomOrderEvent` | Preserve status and time. Replace the note on the person's orders, and on events the person wrote, with `Account erased`. | Notes are free text. **Order retention: OWNER TO DECIDE.** |
| `CustomOrderQuote`, `CustomOrderAcceptance` | Keep the quoted item, amounts and tombstone reference; replace a quote author who is the erased person with `system`. | The accepted quote records what was bought. Whether the quoted item name should also be cleared is **OWNER TO DECIDE.** |
| `HackatimeOAuthAttempt` | Delete the person's rows. | Short-lived sign-in state with no accounting use. |
| `RequisitionUse` | Preserve track, time, order link, and tombstone reference. | Keeps historical requisition usage with retained orders; it does not link a future account back to this tombstone. **Retention and policy basis: OWNER TO DECIDE.** |
| `Fulfiller` | Preserve the row for order history, set alerts off, and replace `addedById` when it names the person. | `FulfillmentCommitment` requires this row, and the database refuses to delete it while commitments exist. The tombstone cannot sign in. **Retention: OWNER TO DECIDE.** |
| `FulfillmentCommitment` | Preserve order, fulfiller, and completion times. | Part of the order fulfillment record. **Retention: OWNER TO DECIDE.** |
| `ReviewPayout` | Preserve amount, status, kind, dates, and pseudonymous reviewer reference. | Needed for payout accounting. **Accounting retention: OWNER TO DECIDE.** |
| `GuidelinesAck` | Preserve acknowledged version and time with a tombstone reference. | Retains a record of which rules version was acknowledged. **Retention: OWNER TO DECIDE.** |
| `SelfReviewException` | Preserve the event and time; replace reason with generic text and clear project reference. | Keeps moderation history without retaining free-text justification. **Retention: OWNER TO DECIDE.** |
| `AgeException` | Preserve the exception event and time; replace reason with generic text and clear project reference. | Keeps the compliance decision without retaining age-related free text. **Retention: OWNER TO DECIDE.** |
| `Ban` | Preserve action, dates, and pseudonymous subject/actor references; replace reason with generic text. | Keeps moderation history needed for safety review. **Retention: OWNER TO DECIDE.** |
| `BanProposal` | Preserve decision state and dates; replace reason with generic text and clear project reference. | Keeps moderation history while removing free-text details. **Retention: OWNER TO DECIDE.** |
| `Violation` | Preserve kind, creator reference, and time; replace note with generic text. | Keeps the moderation event without its free-text note. **Retention: OWNER TO DECIDE.** |
| `ModAction` | Preserve action, time, and pseudonymous actor/subject references; replace detail with generic text. | Keeps moderation history without free-text details. **Retention: OWNER TO DECIDE.** |
| `Report` | Preserve rule category and status; clear detail, mark anonymous, null the person's reporter/resolver fields, and replace target references with `erased` when they identify the person, project, journal, or idea. | Keeps the report decision while removing the narrative and account/content links, which may contain third-party data. **Retention: OWNER TO DECIDE.** |
| `ReportViewer` | Delete rows where the person viewed a report. | Removes a personal staff-view event that is not needed to preserve the report. **Backup retention: OWNER TO DECIDE.** |
| `News` | Preserve public program copy and replace matching `authorId` with `system`. | Keeps published site content while removing account attribution. Review copy manually if it embeds identifying details. **Content retention: OWNER TO DECIDE.** |
| `Event` | Preserve program event content and clear matching `createdById`. | Keeps event information without the creator reference. Review copy manually if it embeds identifying details. **Content retention: OWNER TO DECIDE.** |
| `StatSnapshot` | Preserve overview/track aggregates. Remove the person's rows from weekly/all leaderboards and renumber ranks. | The table contains both aggregate metrics and identified leaderboard rows. **Snapshot retention: OWNER TO DECIDE.** |
| `Ticket` | Keep the support record with generic text, clear title and staff assignments, set Slack author to `erased`, and replace channel/message identifiers with synthetic values. `authorPersonId` points to the tombstone. | Preserves a support event without its message identity or content. **Retention: OWNER TO DECIDE.** |
| `TicketMessage` | Keep message rows on affected tickets with generic text; clear Slack author and timestamp. Also scrub matching author messages on other tickets. | Preserves the support sequence without storing the participant's message or Slack identity. **Retention: OWNER TO DECIDE.** |
| `BotMemoryConsent` | Delete by the person's Slack ID. | Person-keyed bot consent. **Retention: OWNER TO DECIDE.** |
| `BotMemoryFact` | Delete by the person's Slack ID. | Person-keyed, scrubbed bot memory. **Retention: OWNER TO DECIDE.** |
| `BotStyleOptOut` | Delete by the person's Slack ID. | Person-keyed bot preference. **Retention: OWNER TO DECIDE.** |
| `BotJob` | Delete scheduled jobs owned by the person's Slack ID, including their payload. | Removes personal reminders, countdowns, and polls. **Retention: OWNER TO DECIDE.** |
| `BotOutbox` | Delete direct messages addressed to the person's Slack ID and queued replies for affected tickets. | Removes queued text and destinations; already-sent Slack messages are outside this database. **Retention: OWNER TO DECIDE.** |
| `BotHelper` | Delete the person's helper grant and replace `addedBy` where it names them. | Removes helper access while retaining other helpers' grants. **Retention: OWNER TO DECIDE.** |
| `BotFact` | Preserve curated program facts; replace matching `addedBy` with `erased`. | The table is staff-authored reference content, not person-keyed memory. Review any exceptional personal wording. **Retention: OWNER TO DECIDE.** |
| `BotChannelSummary` | No per-person update. Bullets pass through the bot's scrubber and rows expire after the existing 60-day window. | A channel/day summary has no participant key, so selective deletion is not reliable. **Owner must decide whether this is sufficient before enabling the job.** |
| `BotQaCache` | No per-person update. Questions are scrubbed for names, ages, handles, and links; rows use the existing 90-day cleanup. | Global documentation cache without a person key. **Retention: OWNER TO DECIDE.** |
| `BotStyleNote` | No per-person update. | Global style configuration without a person key. Review if it ever contains an individual-specific note. **Retention: OWNER TO DECIDE.** |
| `ShopSave` | Delete the person's saved wishlist items. Included in the account export. | Person-keyed wishlist (`personId`, cascade). Erased by `privacy-erasure.ts` and exported by `privacy-data.ts`. **Owner to approve retention.** |
| `WebhookReplay` | No per-person update. Rows are keyed by webhook signature and removed by the session-cleanup job after the webhook tolerance. | Replay guard with no person key. **Owner to approve retention.** |
| `FeatureFlag` | No per-person update. | Global feature switches with no person key. **Owner to approve retention.** |
| `ShopItem` | No per-person update. Order rows keep their item references, as above. | Shop catalog with no person key. **Owner to approve retention.** |
| `ShopOptionStock` | No per-person update. | Stock counts per item option with no person key. **Owner to approve retention.** |
| `FormConfig` | No per-person update. Participant answers are in `FormSubmission`, which is erased by person. | Owner-authored form definitions with no person key. **Owner to approve retention.** |
| `Poll` | No per-person update. Individual votes are in `PollVote`, which is erased by person. | Poll definitions with no person key. **Owner to approve retention.** |
| `CommunityGoal` | No per-person update. | Community goals with no person key. **Owner to approve retention.** |
| `ProgramOperation` | No per-person update. | Program operation windows (slug, name, dates) with no person key. **Owner to approve retention.** |
| `AirbridgePreviewCheck` | Not handled by the erasure job. Rows are keyed by project number and an external `unifiedId`, with no link to `Person`. | Disposition not decided. **Owner to decide.** |

## Other stores and limits

| Store | Handling / limitation | Retention |
| --- | --- | --- |
| Local image files (`.uploads` / `LOADOUT_UPLOAD_DIR`) | Removed through the existing upload adapter before the database transaction commits. The adapter ignores already-missing files. A failed removal leaves the request open for a later scheduled retry. Files without a `JournalMedia` row cannot be discovered by this job. | **Orphan-file and backup retention: OWNER TO DECIDE.** |
| Hack Club Auth / Hackatime provider records | The local Person fields and Hackatime link (with its stored tokens) are removed. The Hackatime grant is revoked upstream when `HACKATIME_OAUTH_REVOKE_URL` is set and linking is configured; Hackatime linking is not live yet. No provider-side deletion of Hackatime or Hack Club Auth records is requested. | **Upstream retention: OWNER TO DECIDE.** |
| Slack history | Local memory, recipient outbox, and local ticket content are removed or scrubbed. Messages already delivered to Slack are not recalled by this job. | **Upstream retention: OWNER TO DECIDE.** |
| Database backups and point-in-time recovery | A live transaction cannot remove pre-erasure backup copies. | **Backup expiry and restore handling: OWNER TO DECIDE.** |
| Host, proxy, and provider logs | The repository writes runtime logs to stdout and has no per-person log erasure adapter. Some log sinks are configured outside this repository. | **Log fields, access, and retention: OWNER TO DECIDE.** |
| Browser session storage | The new-project and journal writers can keep unsent drafts in the participant's browser. The server cannot clear another device's `sessionStorage`. Database session deletion makes the login cookie unusable but does not erase the cookie value immediately. | **Client-side draft and cookie cleanup policy: OWNER TO DECIDE.** |
| Reviewer browser storage | Reviewer note drafts are held locally and are not linked back through a server-side person key. | **Client-side draft expiry and deletion: OWNER TO DECIDE.** |

## Stores not keyed to a person

`LoginAttempt` contains short-lived OAuth state and a nonce hash and has no `Person` key; it is single-use and expired attempts are removed by the sign-in path. `ShipsSnapshot` contains aggregate counts only. `RateLimitHit` IP buckets, anonymous form submissions, channel summaries, and provider logs do not have a reliable person mapping; their limits are documented above. Global catalogs, polls/events, feature flags, program configuration, and `JobRun` count summaries are not person records.

The job can only run after the owner approves the retained-record, provider, browser-storage, log, and backup policies and sets `LOADOUT_ERASURE_JOB_ENABLED=1`.
