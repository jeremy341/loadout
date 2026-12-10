# Hackatime Link Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace self-asserted Hackatime IDs with an optional, participant-consented, provider-verified account link that stores tokens safely and maps real projects to LOADOUT projects.

**Architecture:** Keep provider details behind explicit environment configuration and a pure OAuth adapter. Store single-use attempt hashes and consent state in Postgres, encrypt per-user tokens with the versioned PII helper, and reuse the existing 120-day project/time sync. Keep the participant UI in the existing project wizard.

**Tech Stack:** Next.js App Router, TypeScript, Prisma/PostgreSQL, Bun tests, Web Fetch API.

**Spec:** `.ulpi/design/hackatime-link-consent.md` plus the assigned Package C requirements in the release audit.

## Global Constraints

- `HACKATIME_LINK_ENABLED` is off unless exactly `on`.
- OAuth endpoints, client credentials, scopes, redirect URI, user-info URL and account-ID field have no defaults; provider values must be supplied by the owner.
- Consent is persisted before token or user-info requests. State and browser nonce are hashed and single-use.
- Tokens remain server-side, encrypted with `LOADOUT_PII_KEY`, never logged or returned to the browser.
- Unlink removes all LOADOUT-stored link, token, consent, mapping and time data. Person deletion cascades to OAuth attempts.
- Do not read Pixl's AGPL app, copy Pixl OAuth/JWT/token-in-URL behavior, contact external services, start shared servers/databases, or modify other packages' files.

## Review Focus

- Missing or malformed provider configuration must stop before any network request; test the complete and incomplete configuration cases.
- Wrong, expired, replayed or mismatched OAuth state/nonce must not exchange a code; test the attempt-consumption rules.
- Invalid provider identity or relink to a different account must not retain old time/mappings; test account replacement and unlink cleanup.
- Expired tokens, refresh failures and 429 responses must stay generic and throttled; test provider errors and the 10-minute manual refresh limit.
- Forged project names or another person's project ID must not create mappings; test owner-scoped mapping inside the project-creation transaction.

---

### Task 1: Provider adapter and token protection

**Files:** `apps/landing/lib/platform/hackatime/oauth.ts`, `oauth.test.ts`, and `apps/landing/reviewer-dash/lib/crypto.ts` with `crypto.test.ts`.

- [x] Add feature/config parsing with no guessed endpoint, scope or identity defaults; make PKCE opt-in and configurable.
- [x] Add mocked authorization URL, authorization-code exchange, user-info identity extraction, refresh exchange, 429/error and malformed-response tests.
- [x] Support a previous PII key during key rotation and test re-encryption behavior without storing plaintext.

### Task 2: Schema, persistence, routes and sync

**Files:** Prisma schema/migration; `hackatime/data.ts`, `oauth-data.ts`; `/api/auth/hackatime/{start,callback}` routes; privacy erasure model list and related tests.

- [x] Add hashed, expiring, single-use OAuth attempts and nullable consent/token fields to `HackatimeLink`.
- [x] Add transactional owner-verified link/relink, encrypted token refresh, consent recording, unlink deletion and owner-scoped project mapping.
- [x] Gate the sync job and project listing on the feature flag and persisted consent; pass per-user bearer tokens to the existing API adapter.
- [x] Add DB-harness tests for consent-before-fetch, relink, unlink, mapping ownership, refresh throttle, API failures and cascade erasure.

### Task 3: Participant UI and project mapping

**Files:** `.ulpi/design/hackatime-link-consent.md`, its index entry, `HackatimeProjects.tsx`, both wizard variants, the new-project page/action and `wizard.css`.

- [x] Add disabled, not-configured, consent, linked/project, refresh, relink, unlink and error states from the brief.
- [x] Submit selected Hackatime project names with project creation and persist mappings in the same transaction.
- [x] Add UI tests for the honest placeholders, disclosure text and linked project list.

### Task 4: Setup note and verification

**Files:** `apps/landing/.env.example`, `docs/development/SETUP.md`, and any focused tests added above.

- [x] Append one empty-value environment block and document provider-confirmed setup inputs without naming a real endpoint or scope.
- [x] Run focused tests, the full Landing unit suite with database tests skipped when unavailable, lint, typecheck, deadcode, design-debt, build, and `git diff --check`.
- [ ] Inspect and commit only the assigned package paths; do not push or publish.
