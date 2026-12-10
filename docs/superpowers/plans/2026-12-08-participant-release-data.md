# Participant Release Data Implementation Plan

> **For agentic workers:** implement in the assigned participant checkout. Work test-first; do not touch reviewer routes, Prisma schema, or public Docs.

**Goal:** Replace participant fixture progress with per-person approved-time and ledger values, gate Community fixtures, and label Shop catalog values provisional.

**Architecture:** Reuse `ownTrackProjects` and `ledgerBalances` as the data sources. Aggregate approved minutes per track, derive levels and XP using current rules, and use zero values when no rows exist. Keep Community samples behind one environment resolver and visibly label them. Preserve the existing `shop-ordering` flag at the server action.

**Tech Stack:** Bun, TypeScript, Next.js server components/actions, Prisma data readers, `bun:test`.

**Spec:** `.ulpi/design/participant-release-data.md`

## Global Constraints

- Production must not present fixture progress, Ore, Era values, or Show & Tell records as real participant data.
- Community sample preview is allowed only outside production or with `NEXT_PUBLIC_LOADOUT_SAMPLE_PREVIEW=1`, and must show `Sample preview`.
- Shop catalog prices, level gates, availability, stock, and fulfilment remain visibly provisional.
- Preserve the four tracks and four quality dimensions; Research Mode remains a modifier.
- No schema changes, reviewer routes, public Docs edits, secrets, external posts, or pushes.
- Keep cyclomatic complexity at or below 9, parameters at or below 4, and nesting at or below 3.

## Review Focus

- Empty approved-time rows must yield LV.0, zero hours, and zero XP, not fixture values; test profile and track consumers.
- Unknown tracks and negative minutes must not inflate a builder's progress; test aggregation.
- `NODE_ENV=production` with the preview flag absent or empty must expose no Era or session fixtures; test the resolver and lookups.
- The explicit production preview flag may expose fixtures only behind a visible label; test the flag branch.
- With ordering off, the action must return an error and never invoke the order writer; test the action.

---

### Task 1: Per-person profile and track progress

**Files:** `apps/landing/lib/platform/progress.ts`, new `progress-data.ts`, their tests, `ProfileView.tsx`, `ProfileBadges.tsx`, `profile-view.ts` and tests, Track detail `page.tsx`, `LevelStrip.tsx`.

- [x] Add failing tests for aggregating approved minutes into per-track hours, levels, and XP; include empty rows, unknown tracks, and non-positive minutes.
- [x] Run the focused tests and confirm they fail for the missing per-person aggregation.
- [x] Reuse `ownTrackProjects(personId)` in a server reader; derive all four track rows and default unavailable pending hours to zero.
- [x] Pass the signed-in or profile Person's rows to the profile badges and Track page; keep Ore sourced from `ledgerBalances(personId)`.
- [x] Run the focused progress, profile-view, and track tests.

### Task 2: Production Community states

**Files:** `apps/landing/lib/platform/community.ts` and tests, Community `page.tsx`, Events `page.tsx`, Show & Tell `[id]/page.tsx`, Community preview label/empty-state usage, `apps/landing/.env.example`.

- [x] Add failing tests for production with no preview flag, explicit preview flag, empty session lookup, and empty Era selection.
- [x] Run the focused Community tests and confirm they fail for production fixture exposure.
- [x] Implement the shared environment gate; pass null/empty states in production and show a `Sample preview` label on every enabled sample surface.
- [x] Preserve database-backed team Events, News, Goals, and Leaderboard data.
- [x] Run the focused Community tests.

### Task 3: Provisional Shop values and order guard

**Files:** `apps/landing/lib/platform/shop.ts` and tests, Shop list/item pages and actions, affected Orders wishlist pages, and a focused server-action test.

- [x] Add failing tests for production Shop values with no approved-time rows and for the order action when the existing flag is off.
- [x] Run the focused Shop and action tests and confirm they fail for fixture pricing or an unguarded write.
- [x] Feed real per-person approved track hours and available ledger Ore into Shop and wishlist pricing; add visible provisional copy to every catalog-price surface.
- [x] Preserve `shopOrderingOn()` and prove the action returns its closed error without calling `placeOrder` when disabled.
- [x] Run the focused Shop and action tests.

### Task 4: Verification and commit

- [x] Run landing lint, typecheck, deadcode, design-debt, and the full unit suite; do not start a DB or shared-port server. Build and e2e were not run.
- [x] Record that live DB, browser, viewport, and axe checks were not run.
- [x] Review the scoped diff, run `git diff --check`, stage explicit paths, and create one commit without attribution trailers.
