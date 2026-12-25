# Local contributor setup

[WORKFLOW.md](WORKFLOW.md) contains the complete non-recursive clone and branch procedure. All four reference repositories and tracked design images come from that checkout; do not manually duplicate them into application code.

## Application

Use Bun 1.3.14 from the repository root:

```powershell
bun install --frozen-lockfile
bun run dev
```

The local site defaults to http://localhost:3000. Docs are at /docs/start. Stop with Ctrl+C. If that port is busy, use `bun run --cwd apps/landing dev --port 3002`.

## Tool versions

What the repository pins, and what it does not. Each line names the file that holds the value.

| Tool | Pinned here | Where it is set | Note |
| --- | --- | --- | --- |
| Bun | 1.3.14 | `package.json` (`packageManager`); `.github/actions/install-landing/action.yml` | CI and the Nest deploy workflow install this version through that action. |
| Node | Not pinned | No `engines` field, `.nvmrc` or `.node-version` in the repository | CI does not run `setup-node`, so it uses the runner's Node. The Nest host puts Node 24 on its PATH (`apps/landing/scripts/deploy-nest.sh`). The Node version for Vercel is set in the Vercel project settings, not here. [owner: confirm the Vercel value] |
| Next.js | 16.5.1 | `apps/landing/package.json` | |
| Playwright | `^1.56.1` in the package; 1.63.0 in the lockfile | `apps/landing/package.json`; `bun.lock` | CI runs the browser jobs in `mcr.microsoft.com/playwright:v1.63.0-noble`. Change the package and the image together. |
| PostgreSQL | 16 locally | `apps/landing/compose.yaml` | CI uses `postgres:17` for its service containers (`.github/workflows/ci.yml`). The two differ today. |

CI runs one Repository integrity job, one Landing quality job and twelve browser jobs (one per Orry file, plus ten shards of the rest of the suite). See [the required-check contract](required-checks.md).

Lint, typecheck, unit, build and browser commands are listed in WORKFLOW.md. Browser tests normally start their own server on 3001; LOADOUT_TEST_PORT overrides the port and LOADOUT_TEST_BASE_URL overrides its address. CI runs the browser suite against `next dev`, one worker per shard, because the local test accounts it signs in with are disabled in a production build.

A local unsharded run defaults to one worker and `next dev`. `LOADOUT_E2E_WORKERS` overrides the worker count, but several specs mutate one shared seeded account, so higher counts need those specs isolated first. `LOADOUT_TEST_PROD=true` builds once and serves that build instead (`bun run build && bun run start`): the start is slower, but a long run avoids compiling every route on first use. `LOADOUT_E2E_MATCH` limits the run to named specs, and `LOADOUT_TEST_REUSE_SERVER=true` reuses an already-running server on the same port. The browser suite forces `LOADOUT_UPLOADS` and `LOADOUT_PLATFORM_PASSWORD` off through `playwright.config.ts`, so local values in `.env.local` do not break it.

## Environment names

Optional public configuration is documented in `apps/landing/.env.example`; local private files are ignored.

| Name | Purpose |
| --- | --- |
| DATABASE_URL | PostgreSQL connection string. Required for the platform, sign-in and the database-backed tests. The homepage and Docs work without platform credentials. |
| NEXT_PUBLIC_LOADOUT_SITE_URL | Valid HTTPS origin for metadata/indexing configuration. |
| NEXT_PUBLIC_LOADOUT_JOIN_URL | RSVP destination; defaults to the public interest form. |
| NEXT_PUBLIC_LOADOUT_LOGIN_URL | Optional confirmed login destination; leave unset while unavailable. |
| NEXT_PUBLIC_LOADOUT_COMMUNITY_URL | Optional confirmed community destination. |
| LOADOUT_ALLOW_INDEXING | Indexing only when true with a valid origin; Vercel previews remain excluded. |
| LOADOUT_PLATFORM_PASSWORD | Temporary. Optional shared admin password required before Hack Club Auth. When set, the sign-in page asks for it and `/api/auth/hackclub/start` checks a 7-day HMAC unlock cookie; unset disables the gate. |
| LOADOUT_BAN_HASH_KEY | Secret, 32 characters or more, that must never change. Account erasure keys the only record it keeps of a banned account with it ([erasure inventory](erasure-inventory.md)). Required before `LOADOUT_ERASURE_JOB_ENABLED=1`. |
| LOADOUT_SPONSOR_PASSWORD | Optional. One shared password (12 characters or more) for the Sponsor tab on the sign-in page. Each sign-in creates a private guest account (the `sponsor` role, `lib/platform/sponsor-login.ts`) that lives for 20 minutes: the account, its session and everything it wrote are then deleted by the `sponsor-cleanup` job (every five minutes) and by the next sponsor sign-in. What a guest writes is shown to that guest only. The guest may create its own projects and journal entries, bookmark, edit its profile, post an idea and save a shop item; it cannot order, ship for review, earn Ore, comment, give kudos, invite collaborators or link outside services. Off when unset or shorter; when the shared gate is on, it also unlocks the gate, for the same 20 minutes (a longer unlock the visitor already has is kept). |
| LOADOUT_ADMISSION_REQUIRED | Temporary. Participant-write admission gate. Unset or any value other than true leaves this gate off in staging; set to true before a real pilot. |
| LOADOUT_PILOT_COHORT_EMAILS | Optional comma-separated email allow-list used when admission is required. Unset or blank means no cohort allow-list. |
| LOADOUT_CUSTOM_ORDERS_ENABLED | Off unless exactly `on`. Opens the staged Custom Orders request, review, quote, and acceptance workflow. |
| LOADOUT_SEED_DATABASE | Required by the seed scripts (`scripts/seed-*.ts`): must repeat the database name in `DATABASE_URL` (`loadout_dev` locally). The seeds also refuse any host other than `localhost`, `127.0.0.1` or `::1`. |
| LOADOUT_SEED_ALLOW_HOST | Optional single extra database host the seed scripts accept, for a throwaway database only (CI names its `postgres` service). |

The homepage and public Docs settings are existing, not new Docs credentials. Markdown and search need no secret or external search service.

### Participant admission gate

LOADOUT_ADMISSION_REQUIRED is off by default in staging. Before a real participant pilot, the owner must set it to true. With the gate on, participant writes require stored verified eligibility and, when LOADOUT_PILOT_COHORT_EMAILS is configured, an email match in that list. A blank cohort variable means that no cohort list is configured. The gate does not stop sign-in; the participant account page and sign-out remain available.

### Optional platform password gate

This gate is temporary and will be replaced. `LOADOUT_PLATFORM_PASSWORD` is optional and off when unset or blank. When set, `POST /api/auth/platform-gate` accepts the shared password (same-origin, rate limited per IP) and sets a 7-day unlock cookie. After that the person still signs in with Hack Club Auth as usual. The gate covers only the platform sign-in; the public homepage and Docs stay open with or without it. Keep the value in the ignored local env file or the host's environment settings, never in Git, logs or chat. Working note (20 Nov 2026): the gate is a pre-launch access control, not a confirmed live-service claim.

### Hackatime participant link

The participant link stays off unless `HACKATIME_LINK_ENABLED` is exactly `on`. Before enabling it, the owner must get Hackatime's current OAuth contract and supply the client ID and secret, exact registered callback URI, authorization and token endpoints, user-info endpoint, account-ID field path in that response, and approved scopes. These values have no code defaults; the UI remains “not connected” while any required input is missing. If Hackatime offers a token revocation endpoint (RFC 7009), set it as `HACKATIME_OAUTH_REVOKE_URL`: account erasure revokes the stored grant there after deleting the tokens. Set `HACKATIME_OAUTH_PKCE` to `on` only if Hackatime confirms S256 PKCE support. Keep the existing `LOADOUT_PII_KEY` configured so per-user tokens can be encrypted. During key rotation, set the former key as `LOADOUT_PII_PREVIOUS_KEY`; keep it until each linked account has synced and its token ciphertext has been rewritten with the current key. No provider values belong in this repository.

## Checkout layout

A recommended local layout for people with more than one checkout or task. It is a convenience, not a build requirement. A fresh clone is fully usable on its own. Nothing in the layout is read by the application, so do not add a sibling folder to a build path, import or CI configuration.

```text
workspace/                    local folder, not versioned
  loadout/                    this repository, checked out on main
    internal/                 local-only notes, reports and art sources (see below)
  worktrees/                  one short-lived worktree per pull request, removed after it merges
  <companion checkouts>/      Orry, Goose Lee and others, each in its own repository
```

Companion projects have their own repositories. Keep them outside this repository, and never vendor their code, tokens, databases or `.env` files here.

## Worktrees and the main checkout

Keep the `loadout/` checkout on `main`, updated with `git pull --ff-only`, and do task work in a worktree. One branch per worktree. Never check out the same branch in two places; git refuses it.

```powershell
cd loadout
git fetch origin
git worktree add ..\worktrees\fix-nav -b fix/nav origin/main
cd ..\worktrees\fix-nav
git submodule update --init
bun install --frozen-lockfile
```

Each worktree needs its own dependencies and, for the landing app, its own dev port. Remove a worktree only after its pull request has merged and `git status` is clean. Never remove a worktree you did not create.

```powershell
git worktree remove ..\worktrees\fix-nav
git worktree prune
```

If the main checkout is dirty, classify tracked and untracked changes against the live base before you touch anything. Do not reset, stash or delete someone else's files. See [WORKFLOW.md](WORKFLOW.md).

If local branches show commits that `origin` no longer has (the history rewrite of 11 October 2026), save any unique work, switch away, then run `git fetch origin && git branch -f main origin/main`.

## Local-only material

Audits, Playwright output, review captures and PR drafts belong in an `internal/` folder inside the checkout. The root `.gitignore` lists `/internal/`, so git ignores it. Keep those files out of version control anyway. `.env*`, `.vercel/`, `node_modules/`, `.next/` and test output stay ignored. Never commit a database, browser profile or trace.

## Common failures

- An empty reference folder in a new worktree: run `git submodule update --init` there.
- A Stardance nested `secrets` error: you used recursive initialization. Re-run without `--recursive`.
- Stale commit SHAs from before 11 October 2026: see the history note above.
- `next-env.d.ts` changes after a build: leave generated-only changes out of commits.
- Credential warnings in a sandbox: verify the host-backed environment instead of repeating `gh auth login`. Never print a token.

## Windows notes

A sandbox may report stale gh credentials or block Bun filesystem access. Verify the host-backed environment rather than repeating login; see WORKFLOW.md. Do not print credentials. Install failures are environment evidence, not proof of a code defect.

Generated next-env.d.ts may point to dev/build type output after running Next. Keep unintended generated-only changes out of commits.
