# Deployment and rollback

[WORKFLOW.md](WORKFLOW.md) owns the branch pipeline. [Nest host setup](nest-host-setup.md) owns the Nest host and artifact contract. The [backup and rollback runbook](backup-and-rollback.md) owns database and binary recovery.

## Pipelines from main

Merging a pull request into `main` starts two deployments. Pull requests also get Vercel previews.

| Target | What starts it | Gate | Evidence to record |
|---|---|---|---|
| Vercel Production, [loadout.dino.icu](https://loadout.dino.icu/) | Vercel's Git integration; Production branch `main` | Vercel builds the merged commit | Vercel deployment on that commit, status Ready |
| Nest host | `.github/workflows/deploy-nest.yml` on push to `main` | Runs only when repository variable `NEST_DEPLOY_ENABLED` is `true` | Workflow run result and the host's readiness response |

Vercel preview URLs are generated per deployment. They do not replace the stable domain.

The Nest workflow checks that the repository variables `NEXT_PUBLIC_LOADOUT_SITE_URL` and `LOADOUT_REVIEW_HOST` are set. It builds `apps/landing`, verifies the artifact inventory with `scripts/check-nest-artifact.ts`, and packs a release archive. It uploads the archive over SSH to the host (host and user from the `NEST_HOST` and `NEST_USER` secrets, key from `NEST_DEPLOY_KEY`, host key from `NEST_KNOWN_HOSTS`) and checks a SHA-256 checksum before it moves the file into place. Then it runs `apps/landing/scripts/deploy-nest.sh` on the host with the app root `/srv/loadout`. That script runs the configuration preflight and migrations before it changes release pointers, checks readiness on a candidate port, and then replaces the PM2 process. Details are in [Nest host setup](nest-host-setup.md).

## Vercel project

- Vercel project `jerry-team1/loadout-ysws`, linked to the repository `jeremy341/loadout`.
- Application root `apps/landing`; framework Next.js; Production branch `main`.
- Stable Production domain: `https://loadout.dino.icu/`. The Vercel hostname `loadout-ysws.vercel.app` is kept as a redirecting alias (record of 2026-10-19).
- Deleting the Vercel project removes its deployments, domains, environment variables and settings. Do not delete it as a rollback step.
- The first demo (2026-10-05) used project `jerry-team1/loadout` at `loadout-jerry-team1.vercel.app`. Vercel renamed the project, so that URL is historical.

## Verify a deployment

- Vercel reports the intended branch and commit.
- The build completed and the deployment is Ready.
- Production uses the stable `loadout.dino.icu` domain.
- A pull request preview has its own generated URL.
- The deployed homepage has the expected RSVP link and metadata. Check Docs topics, deep links, search and homepage navigation.
- For Nest, the workflow run succeeded and `GET /api/health/ready` on the host returns 200 (see [Nest host setup](nest-host-setup.md)).

A local build or a successful push alone does not prove deployment.

## Release

Use a temporary branch, a pull request and `main` with the required checks ([required checks](required-checks.md)). Do not bypass checks, alter protections or use a direct production deployment to skip them.

Record the `main` SHA, the Vercel deployment link and the smoke-check result before posting the Docs release summary (see [content authoring](content-authoring.md)).

## Roll back application content

Prepare a targeted revert on a temporary branch from current `main`. Inspect the diff to preserve unrelated later work, run the relevant checks, and use the same pull request route to `main`.

A content rollback may also need a corrected release-feed post and a Netics source refresh. Do not delete the Vercel project, rewrite shared Git history, remove secrets or change domains as a rollback shortcut.

For a change that touches the database schema, follow the [backup and rollback runbook](backup-and-rollback.md). A binary rollback does not reverse migrations. Retain URL redirects and old heading aliases when possible so published links continue to work.
