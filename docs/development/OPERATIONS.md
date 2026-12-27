# Operations

This page covers how a change reaches production and how to check it. [WORKFLOW.md](WORKFLOW.md) owns branches, checks and merging. [Slack bot operations](slack-bot-operations.md) covers the bot.

## Pipelines from main

Merging a pull request into `main` starts two deployments. Pull requests also get Vercel previews.

| Target | What starts it | Gate | Evidence to record |
| --- | --- | --- | --- |
| Vercel Production, [loadout.dino.icu](https://loadout.dino.icu/) | Vercel's Git integration; Production branch `main` | Vercel builds the merged commit | Vercel deployment on that commit, status Ready |
| Nest host | `.github/workflows/deploy-nest.yml` on push to `main` | Runs only when repository variable `NEST_DEPLOY_ENABLED` is `true` | Workflow run result and the host's readiness response |

Vercel preview URLs are generated per deployment. They do not replace the stable domain.

## Vercel project

The project, its domains, its environment variables and its Node.js version are held in Vercel, not in this repository. The facts below come from the record of 2026-10-19 and were not re-checked against Vercel.

- Vercel project `jerry-team1/loadout-ysws`, linked to the repository `jeremy341/loadout`.
- Application root `apps/landing`; framework Next.js; Production branch `main`.
- Stable Production domain: `https://loadout.dino.icu/`. The Vercel hostname `loadout-ysws.vercel.app` is kept as a redirecting alias (record of 2026-10-19).
- Deleting the Vercel project removes its deployments, domains, environment variables and settings. Do not delete it as a rollback step.
- Vercel's Node.js version is a project setting. It is not in this repository. [owner: confirm the value]

## Nest host (staging path)

Nest hosting is a staging path. This section describes the checked-in release contract. Host details are kept outside this repository.

### The workflow

- The workflow runs on pushes to `main`. It does nothing unless the repository variable `NEST_DEPLOY_ENABLED` is `true`.
- Repository secrets: `NEST_HOST` and `NEST_USER` (the host and account), `NEST_DEPLOY_KEY` (the SSH key for that account), and `NEST_KNOWN_HOSTS` (the pinned host key).
- Repository variables, checked before the build: `NEXT_PUBLIC_LOADOUT_SITE_URL` and `LOADOUT_REVIEW_HOST`.
- It installs Bun 1.3.14 through the install action. It does not pin Node, so the build uses the runner's Node version.
- The release archive holds `apps/landing`, the repository-root `content/docs`, root `node_modules`, the root package manifest and `bun.lock`. The `node_modules` copy includes development dependencies. Whether the archive should ship production dependencies only is open. [owner: confirm]
- Before packaging and again after extraction, the build inventory checks Docs Markdown, Prisma migrations, public assets, `.next/static`, Next SWC and Sharp native packages.
- The workflow packs a release archive and uploads it over SSH, pinned to the `NEST_KNOWN_HOSTS` key. It checks a SHA-256 checksum before it moves the file into place, then runs `apps/landing/scripts/deploy-nest.sh` on the host. That script runs the configuration preflight and migrations before it changes release pointers, checks readiness on a candidate port, and then replaces the PM2 process.

### Runtime configuration

Set the public build variables as GitHub repository variables, and repeat the same values in the host's shared runtime environment. The deploy preflight requires these names in that environment:

- `DATABASE_URL`
- `HCA_CLIENT_ID`
- `HCA_CLIENT_SECRET`
- `HCA_REDIRECT_URI`
- `CRON_SECRET`
- `LOADOUT_REVIEW_HOST`
- `NEXT_PUBLIC_LOADOUT_SITE_URL`
- `LOADOUT_TRUST_PROXY`, set to `true`
- `LOADOUT_BAN_HASH_KEY`, 32 characters or more, required once `LOADOUT_ERASURE_JOB_ENABLED` is `1`. It must never change once set ([erasure inventory](erasure-inventory.md)).

Keep values in the host secret store. Never put a secret value in Git, a workflow log, a cron entry or this page. The readiness response reports missing names and never returns values.

Fraud integrations are opt-in. The Nest deploy sets `LOADOUT_PRECHECK` to `off` when it is absent; the app itself leaves the pre-check on unless the value is `off`, so set it on any other host. Fraudy needs `LOADOUT_FRAUDY_KEY`. Robert needs `LOADOUT_TELESCREEN_URL` and `LOADOUT_TELESCREEN_KEY`. Robert is not optional for a live review queue: a software ship that passes the first review waits at `fraud-review` until Robert scores it, so without these two settings no software ship can be fully approved unless the switch below is on or an owner moves it on. Hardware ships go straight to the second pass. `LOADOUT_APPROVE_WITHOUT_FRAUD_SCORE` (off unless exactly `on`, and ignored while both Telescreen settings are present) lets an owner or a final reviewer move a parked software ship to the final pass without a score, one ship at a time, from the ship's page on the desk. At any other time only an owner can do that, from Actions, with a written reason that the audit row and the ship's notes keep. The desk says that no fraud score was run, and the audit rows for the move and for the final verdict record `fraudScore: "not run"`. Turn it on only while there is no Telescreen access: nothing else checks those ships for fraud. The public Docs say software approvals wait for the score, so correct them if the program runs with this on. When a service is not configured, its route records a `JobRun`, and the cron log reports `skipped: not configured` without failing the scheduler.

### Readiness and scheduled jobs

- `GET /api/health` is liveness. It does not depend on external services.
- `GET /api/health/ready` returns 200 only when PostgreSQL answers, the migration names match the release, the required auth and reviewer-host names are present, and the Docs corpus loads. Otherwise it returns 503 with the failed check names only.
- Deployment checks the artifact, the required configuration, the migrations and candidate readiness before it changes the live release.
- The scheduler runs `fraud-precheck` and `fraud-robert-sync`. Each request is authenticated with `CRON_SECRET`, and each writes a `JobRun` row. Other schedules are defined in `apps/landing/scripts/deploy-nest.sh`.

## Launch checklist: outside services

A live YSWS needs these. This is a list of what is missing, not a claim that any of it works: nothing here has been verified against a live provider, and the [staging posture](staging-posture.md) still applies. `/api/health/ready` does not check this list. For the services with no client yet, `bun run scripts/check-integrations.ts` in `apps/landing` prints what is still unset, by name only. Every variable is described in `apps/landing/.env.example` (the bot's in `apps/bot/.env.example`).

### The code exists: fill in the values

| Service | Variables | The owner supplies |
| --- | --- | --- |
| Hack Club Auth | `HCA_CLIENT_ID`, `HCA_CLIENT_SECRET`, `HCA_REDIRECT_URI`, `HCA_SCOPES`; `LOADOUT_HCA_ADDRESS` with `LOADOUT_PII_KEY` for addresses | A registered app, and the `address` scope ticked by HQ (see the sign-in smoke below) |
| Slack | `SLACK_BOT_TOKEN`, `SERVICE_KEY_SLACK_BOT`, `BOT_ADMIN_SLACK_IDS`, the channel ids; the bot also needs `SLACK_APP_TOKEN` | A Slack app and its channels ([bot operations](slack-bot-operations.md)) |
| Hackatime account link | `HACKATIME_LINK_ENABLED`, `HACKATIME_OAUTH_*` | An OAuth app and a confirmed provider contract |
| Fraud desk (Telescreen) | `LOADOUT_TELESCREEN_URL`, `LOADOUT_TELESCREEN_KEY`, `LOADOUT_FRAUD_WEBHOOK_SECRET`, `CRON_SECRET` | An event on the desk, its key and its webhook secret |
| Fraudy | `LOADOUT_FRAUDY_KEY` | A key allowed to call the AI check |
| Hack Club Ships archive | `LOADOUT_YSWS_ARCHIVE_URL` | The confirmed list address. The double-dip check reads it |

### No client yet: values alone do nothing

| Service | Variables | The owner supplies | Still to build |
| --- | --- | --- | --- |
| Airtable YSWS Project Submission | `LOADOUT_AIRTABLE_SYNC` (off), `LOADOUT_AIRTABLE_UNIFIED_TOKEN`, `LOADOUT_AIRTABLE_BASE_ID`, `LOADOUT_AIRTABLE_TABLE_ID` | A base and table for LOADOUT, the confirmed column names, and a token limited to that base (`data.records:read`, `data.records:write`, `schema.bases:read`) | Nothing: final approval and the staff project page send. Run it against the real table once |
| Unified Database | None | LOADOUT registered as a YSWS programme, and who forwards records from the Airtable base | Nothing in this app, if forwarding stays inside Airtable |
| Airbridge | `LOADOUT_AIRBRIDGE_URL` | The confirmed address and what may be looked up | The client |
| HCB | `LOADOUT_HCB_ORG` | The LOADOUT organisation on HCB, and how grants are recorded | The ledger link and grant import |
| Object storage | `LOADOUT_S3_*` (reserved) | A bucket and keys, before uploads are public. Until then `LOADOUT_UPLOADS` writes to `LOADOUT_UPLOAD_DIR` | The storage adapter |
| Email | `LOADOUT_RESEND_API_KEY`, `LOADOUT_EMAIL_FROM` (reserved) | A verified sender domain | Sending |

### Before anything is sent to Airtable

`lib/platform/airtable-submit.ts` sends one record per person on final approval, and only while `LOADOUT_AIRTABLE_SYNC` is `on`.

- [ ] Confirm every column name against the real table (the mapping in `lib/platform/integrations/airtable-record.ts` is provisional).
- [ ] Set `LOADOUT_PII_KEY`, then tick `birthdate` and `address` on the Hack Club Auth app and set `LOADOUT_HCA_BIRTHDATE=on` and `LOADOUT_HCA_ADDRESS=on`. A column stays empty for anyone who has not signed in since.
- [ ] Before `LOADOUT_HCA_BIRTHDATE=on`, change the public Docs that say LOADOUT doesn't ask for a birthday (start, eligibility, FAQ).
- [ ] Settle the draft data sharing text in the public privacy page before the first record leaves the app.

## Verify a deployment

- Vercel reports the intended branch and commit.
- The build completed, and the deployment is Ready.
- Production uses the stable `loadout.dino.icu` domain.
- A pull request preview has its own generated URL.
- The deployed homepage has the expected RSVP link and metadata. Check Docs topics, deep links, search and homepage navigation.
- For Nest, the workflow run succeeded, and `GET /api/health/ready` on the host returns 200.

A local build or a successful push alone does not prove deployment.

## Release

Use a temporary branch, a pull request and `main` with the required checks ([required checks](required-checks.md)). Do not bypass checks, alter protections or use a direct production deployment to skip them.

Record the `main` SHA, the Vercel deployment link and the smoke-check result before you post the Docs release summary ([content authoring](content-authoring.md#verification-and-release-feed)).

## Rollback

### Application content

Prepare a targeted revert on a temporary branch from current `main`. Inspect the diff to preserve unrelated later work, run the relevant checks, and use the same pull request route to `main`. A content rollback may also need a corrected release-feed post and a Netics source refresh. [owner: confirm what the source refresh involves]

Do not delete the Vercel project, rewrite shared Git history, remove secrets or change domains as a rollback shortcut. Keep URL redirects and old heading aliases where possible, so published links keep working.

### Database schema and binaries

- The deploy script runs the configuration checks and `prisma migrate deploy` before it moves the release pointers or changes the process manager. A configuration or migration failure leaves the running release untouched.
- Candidate readiness runs before promotion.
- If the promoted process fails readiness, the script restores the previous release pointer. **This binary rollback does not reverse database schema changes or data writes.** The previous binary works only while the applied migrations stay backward compatible.
- Before migrating, the deploy script runs `pg_dump` into `$APP_ROOT/shared/backups` (owner-only, the newest 7 kept, and any older than 30 days deleted; pruning runs only when a new dump is written, so on a host that is not redeployed an old dump stays). A `pg_dump` that fails stops the deploy; a host without `pg_dump` gets a warning and no backup. These dumps sit on the same host, do not include uploads, can still hold data erased since they were taken, and are not restored by any script.

Before a change that touches the schema, confirm three things: the migration can run with the previous binary (use expand and contract changes when old and new binaries may run against the same schema), a current encrypted database backup and point-in-time window exist, and the uploads and keys needed to read them are recoverable. A database-only backup does not restore uploaded files or keys. The operator runbook for the host is kept outside this repository.

## Hack Club Auth sign-in smoke

**Status:** Owner-run after the Hack Club Auth app is registered. No live HCA credentials or provider account were used for this implementation.

### Register the app

- [ ] Create or confirm the LOADOUT staging app in Hack Club Auth.
- [ ] Register the production callback URI exactly as `https://<site-host>/api/auth/hackclub/callback`. Do not add a trailing slash, query string, or wildcard.
- [ ] If local provider testing is needed, register `http://localhost:3010/api/auth/hackclub/callback` as a separate development URI. Never use it in production.
- [ ] Confirm the app uses the authorization-code flow and whether it supports PKCE with `S256`, accepts `code_verifier` at the token endpoint, and supports the OIDC `nonce` parameter.
- [ ] Approve the least scope set the app needs. The current default is `openid profile slack_id verification_status`; set `HCA_SCOPES` to the exact approved set, including `openid`.
- [ ] Confirm the expected claims and their meaning with HCA. The current `/api/v1/me` reader requires `identity.id` and can read `primary_email`, `first_name`, `last_name`, `verification_status`, and `slack_id`. The app does not rely on an ID token today.
- [ ] If HCA returns an ID token, confirm its issuer, audience, signature keys, expiry, subject, and nonce behavior. This flow does not validate an ID token or its nonce claim; do not treat sending `nonce` as validation.
- [ ] Store the client secret only in the server's secret configuration. Never put its value in `.env.example`, a browser variable, a ticket, or a log.

### Configure and check the deployment

- [ ] Set `HCA_CLIENT_ID`, `HCA_CLIENT_SECRET`, `HCA_REDIRECT_URI`, `HCA_SCOPES`, `NEXT_PUBLIC_LOADOUT_SITE_URL`, and `DATABASE_URL` in the intended environment.
- [ ] Make sure `HCA_REDIRECT_URI` is HTTPS and its host matches `NEXT_PUBLIC_LOADOUT_SITE_URL` exactly.
- [ ] Leave `HCA_PKCE_ENABLED` unset or false until HCA confirms both PKCE S256 and nonce support. Turn it on only for a controlled smoke after that confirmation.
- [ ] Run `bun run scripts/check-hca.ts` from `apps/landing`. It prints configuration names and statuses, not configured values. It also reports whether `DATABASE_URL` is set, because sign-in stores its attempt and session in the database, and checks HCA discovery reachability.
- [ ] Confirm the checker fails when any required setting is missing, the redirect URI is not HTTPS or has the wrong host/path, or `HCA_SCOPES` omits `openid`.

### Use approved test accounts

- [ ] Use only owner-approved HCA test accounts. Do not use participant accounts or real minor data until the owner has approved that use.
- [ ] Have one account that can exercise first sign-in and one existing LOADOUT identity for repeat sign-in. Confirm which email and verification claims each account is expected to return.
- [ ] Do not change eligibility, age, or verification policy during this smoke. Record any mismatch for the owner to decide.

### Verify the browser flow

- [ ] With HCA credentials or database configuration absent, open `/dashboard/sign-in`. It should show **Not configured** and a disabled button. Starting the route must not redirect to HCA or fall back to localhost in production.
- [ ] With valid configuration, start sign-in and confirm HCA receives the exact configured callback URI and approved scopes.
- [ ] With `HCA_PKCE_ENABLED` enabled, confirm the authorization request uses `code_challenge_method=S256` and includes `nonce`. Confirm the token exchange uses the verifier from the short-lived HttpOnly cookie. Do not copy cookie or verifier values into notes.
- [ ] Confirm the nonce and verifier cookies are HttpOnly, SameSite=Lax, Secure in production, and expire with the ten-minute login attempt. The verifier cookie path should be only `/api/auth/hackclub/callback`.
- [ ] Deny provider consent and verify the page shows the fixed denial message.
- [ ] Try a missing, expired, replayed, and wrong-browser state/cookie. Each must fail without creating a session.
- [ ] Complete sign-in. Confirm the callback creates one session and returns to `/dashboard`.
- [ ] Check server logs and visible error URLs for the authorization code, client secret, access token, verifier, provider response body, and personal claim values. None should appear.
- [ ] Repeat sign-in for the existing identity and confirm it returns to the same LOADOUT person without creating a duplicate.

### Record the result

- [ ] Record the HCA app registration owner, approved callback host, scopes, claim meanings, PKCE/nonce support, test-account identifiers in the approved private system, and the date of the live smoke.
- [ ] Keep provider and privacy decisions open until the owner confirms the verification claim contract and whether an ID-token validation step is required before nonce can be treated as a security check.
- [ ] Shipping addresses for the fulfilment desk are opt-in. Only after HQ ticks the `address` scope on the HCA app page, set `LOADOUT_HCA_ADDRESS=on` (and `LOADOUT_PII_KEY`): the app then adds `address` to the requested scopes. With the variable on and the scope unticked, HCA refuses every sign-in, so turn the variable off again first if the scope is ever removed. With it off, fulfillers see "Address not available" and ask the buyer in Slack. Turning it on also makes a mailing address a ship requirement: at the next sign-in the account stores only whether HCA had a complete address, and a "no" blocks submitting. Sessions from before then leave the check waiting.
