# Nest host setup

## Status

Nest hosting is a staging path. This guide describes the checked-in release contract; no host, database, scheduler, backup, or deploy was exercised for this change.

## Host and artifact contract

- The workflow runs on pushes to `main` on Ubuntu Linux x64. It installs Bun 1.3.14 through the install action. It does not pin Node, so the build uses the runner's Node version. The host needs compatible Linux x64 native modules, Node 24 (`deploy-nest.sh` puts `/opt/node24/bin` on the PATH), Bun 1.3.14, PM2, Bash, `curl`, `tar`, and write access to the release root, the PM2 home, `/etc/cron.d`, and the cron log.
- The workflow does nothing unless the repository variable `NEST_DEPLOY_ENABLED` is `true`. Before enabling it, set these repository secrets: `NEST_HOST` and `NEST_USER` (the host and account), `NEST_DEPLOY_KEY` (the SSH key for that account), and `NEST_KNOWN_HOSTS` (the pinned host key). Set these repository variables: `NEXT_PUBLIC_LOADOUT_SITE_URL` and `LOADOUT_REVIEW_HOST`. The workflow checks the two variables before it builds. Keep values in GitHub and on the host, never in this guide or in logs.
- The workflow sends releases to `/srv/loadout`.
- The archive contains `apps/landing`, the repository-root `content/docs`, root `node_modules`, the root package manifest, and `bun.lock`. The build inventory checks Docs Markdown, Prisma migrations, public assets, `.next/static`, Next SWC, and Sharp native packages before packaging and again after extraction.
- The app serves on port 3001 behind the host’s HTTPS reverse proxy. Keep direct public ingress to the app restricted. Deployment readiness starts a candidate on loopback port 3002 before moving release pointers or replacing PM2.
- The shared host environment file is `/srv/loadout/shared/loadout.env`; the deploy script links it as the release’s `.env.local`. The script stores uploads under `/srv/loadout/shared/uploads` unless `LOADOUT_UPLOAD_DIR` is set.

## Configuration names

Set the public build variables as GitHub repository variables and repeat the same values in the shared runtime environment:

- `NEXT_PUBLIC_LOADOUT_SITE_URL`
- `LOADOUT_REVIEW_HOST`

The deploy preflight requires these names in the shared runtime environment:

- `DATABASE_URL`
- `HCA_CLIENT_ID`
- `HCA_CLIENT_SECRET`
- `HCA_REDIRECT_URI`
- `CRON_SECRET`
- `LOADOUT_REVIEW_HOST`
- `NEXT_PUBLIC_LOADOUT_SITE_URL`
- `LOADOUT_TRUST_PROXY` set to `true`

Keep values in the host secret store or the protected shared file. Do not put secret values in Git, workflow logs, cron entries, or this guide. The readiness response reports missing configuration names and never returns their values.

The shared file is dotenv text (`NAME=value` lines, optional quotes), the same format the app reads for `.env.local`. The deploy and the cron runner read it through the app's own loader (`scripts/host-env.sh` and `scripts/print-host-env.mjs`), never as shell, so `&`, spaces and backticks in a value are just text. Avoid `$` in secrets: the app’s loader expands `$NAME` even inside single quotes. Cron runs `node` from the same directory the deploy uses.

Fraud integrations remain opt-in. The deploy script sets `LOADOUT_PRECHECK` to `off` when it is absent. Set it intentionally to enable precheck work. Fraudy requires `LOADOUT_FRAUDY_KEY`; Robert requires both `LOADOUT_TELESCREEN_URL` and `LOADOUT_TELESCREEN_KEY`. When a service is not configured, its route records a `JobRun` and the cron log reports `skipped: not configured` without failing the scheduler.

## Readiness and scheduled jobs

- `GET /api/health` is liveness and does not depend on external services.
- `GET /api/health/ready` returns 200 only when PostgreSQL answers, the database migration names match the release, required auth and reviewer-host names are present, and the Docs corpus loads. Otherwise it returns 503 with failed check names only.
- Deployment checks the artifact, required configuration, migrations, and candidate readiness before changing `current`, `previous`, or the PM2 process. It starts PM2 from the promoted release and installs `/etc/cron.d/loadout` after readiness passes.

The installer schedules `fraud-precheck` at minutes 10 and 40 each hour and `fraud-robert-sync` at minutes 25 and 55. Each request uses `Authorization: Bearer CRON_SECRET`; the route writes a `JobRun` row, while stdout and errors go to `/var/log/loadout-cron.log`. Other schedules are kept in `apps/landing/scripts/deploy-nest.sh`.

Use the [backup and rollback runbook](backup-and-rollback.md) to set host-specific recovery details and rehearse a restore before a real release.
