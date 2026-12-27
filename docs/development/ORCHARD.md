# Orchard deployment

**Internal.** How to run LOADOUT on Orchard, Hack Club's container platform (`orchard.infra.hackclub.com`). Nothing here has been deployed: no Orchard resource has been created, and no image has been pushed. The [Nest path](OPERATIONS.md#nest-host-staging-path) stays as it is. Naming Orchard here does not make any service live ([staging posture](staging-posture.md)).

Both images were built and run on a local Docker engine against a throwaway Postgres 17. Everything about Orchard itself is second-hand, from the pinned reference repositories, and is marked below.

## What is known about Orchard

| Statement | Where it comes from | Standing |
| --- | --- | --- |
| Kubernetes, organised as organization, project, then deployments, databases and ingresses | `references/ysws-template/PROGRESS.md`, record of 2026-08-07 | Reported, unverified here |
| A deployment takes a pre-built image reference; Orchard does not build source | `references/ysws-template` `SETUP.md` and `PROGRESS.md`, 2026-08-07 | Reported. **Conflicts with the next row** |
| A deployment can build a GitHub repository from a Dockerfile path and build context, with auto-deploy | Pixl's deployment notes in `references/pixl`, August 2026 | Reported, later than the row above |
| Scheduled Jobs have a cron expression, a concurrency policy and steps; an `app` step runs a command in a deployment's image with its environment | Pixl's job plan and runbook in `references/pixl` | Reported, unverified here |
| One trusted ingress sits in front of an app and appends the caller's address to `X-Forwarded-For` | Comments in Pixl's proxy and audit code | Reported, unverified here |
| An ingress can carry a protection mode; `orchard` sends every visitor to an internal sign-in, `none` is public | Pixl's deployment notes | Reported, unverified here |
| Environment variables have a `secret` flag | Pixl's `CLAUDE.md`, which requires `secret: true` for every variable | Reported, unverified here |
| Services reach each other at `<deployment>.<namespace>.svc.cluster.local:<port>` | Pixl's bot README | Reported, unverified here |

**Unverified, with no source at all:** persistent volumes (size, access mode, owner user id), health and readiness probe settings, the rollout strategy, the Job time zone, build arguments for a GitHub build, pull credentials for a private registry, database backups and restore, and resource limits.

## Images

| Image | Dockerfile (context is the repo root) | Listens | Runs as | Size on disk when built |
| --- | --- | --- | --- | --- |
| Site | `apps/landing/Dockerfile` | 3000 | uid 1000 | about 850 MB (190 MB compressed); about a third is the Prisma migration CLI |
| Bot | `apps/bot/Dockerfile` | 3000 (`/health` only) | uid 1000 | about 275 MB (70 MB compressed) |

`.dockerignore` is an allowlist: only the root manifests, `apps/landing`, `apps/bot` and `content/docs` enter a build. Env files, `internal/`, `references/`, `docs/` and database files stay out.

### Build arguments for the site

`next build` writes these into the image, so **an image belongs to one public host and one review host**. None of them is secret. Never pass a secret as a build argument.

| Name | Required | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_LOADOUT_SITE_URL` | yes | `https://<PUBLIC_HOST>`. The build fails without it. |
| `LOADOUT_REVIEW_HOST` | yes | `<REVIEW_HOST>`, no scheme. The build fails without it. |
| `LOADOUT_ALLOW_INDEXING` | no | `true` to allow search indexing. Static pages take the value from the build. |
| `NEXT_PUBLIC_LOADOUT_JOIN_URL`, `NEXT_PUBLIC_LOADOUT_LOGIN_URL`, `NEXT_PUBLIC_LOADOUT_COMMUNITY_URL` | no | Leave unpassed to keep the defaults; pass empty for no link. |
| `NEXT_PUBLIC_LOADOUT_SAMPLE_PREVIEW` | no | Private previews only. |

The first two must also be set on the running container. The start command refuses a value that differs from the built one.

### How Orchard gets the image

Pick one. Which of them Orchard supports today is the first thing to confirm.

1. **Orchard builds from GitHub** (how Pixl is described). Point each deployment at this repository, with the Dockerfile path above and the repo root as build context. The site needs its two required build arguments; if Orchard cannot pass build arguments, use the second way.
2. **Pre-built images** (how the template describes it). `.github/workflows/orchard-images.yml` builds both images on pushes to `main` and pushes `ghcr.io/<owner>/loadout-site` and `loadout-bot`, tagged with the commit SHA and `latest`. It is off unless the repository variable `ORCHARD_IMAGES_ENABLED` is `true`, and it needs the variables `NEXT_PUBLIC_LOADOUT_SITE_URL` and `LOADOUT_REVIEW_HOST` (the same ones the Nest workflow uses). A new GHCR package is private, so make it public or give Orchard a pull credential. Deploy by SHA tag, not `latest`.

To build by hand:

```sh
docker build -f apps/landing/Dockerfile --build-arg NEXT_PUBLIC_LOADOUT_SITE_URL=https://<PUBLIC_HOST> --build-arg LOADOUT_REVIEW_HOST=<REVIEW_HOST> -t loadout-site .
docker build -f apps/bot/Dockerfile -t loadout-bot .
```

## What the site container does at start

`apps/landing/scripts/container-start.mjs`, in the order of the Nest deploy:

1. Checks the environment by name, the same list as `deploy-nest.sh` ([required at start](#required-at-start)). A problem exits before anything listens. Values are never printed.
2. Sets `LOADOUT_PRECHECK=off` if unset, and checks that `LOADOUT_UPLOAD_DIR` can be written. It warns when uploads are on and that directory is not a mounted volume.
3. Runs `prisma migrate deploy` with the Prisma CLI in the image. A failure exits and the server never starts.
4. Starts the server on `0.0.0.0:3000`.

Because migrations run before the server listens, a new version cannot serve before its schema exists. To run them as a separate release step instead, run `node scripts/container-start.mjs migrate` (working directory `/app/apps/landing`) in the deployment's image and environment, and set `LOADOUT_MIGRATE_ON_START=false` on the deployment. `node scripts/container-start.mjs check` only checks the environment.

## Resources to create

| Resource | Name (proposed) | Settings |
| --- | --- | --- |
| Project | `loadout` | In the Hack Club organization the owner can use |
| Database | `loadout-db` | PostgreSQL 17 (the version CI tests with). Backups on. Internal address only |
| Deployment | `loadout-site` | Site image, port 3000, **one replica**, volume below |
| Deployment | `loadout-bot` | Bot image, port 3000, **one replica**, no ingress, no volume |
| Volume | `loadout-uploads` | Mounted at `/data` on `loadout-site` (files go to `/data/uploads`), writable by uid 1000 and gid 1000 |
| Ingress | public | `<PUBLIC_HOST>` to `loadout-site:3000`, TLS, protection mode `none` |
| Ingress | review | `<REVIEW_HOST>` to `loadout-site:3000`, TLS, protection mode `none` (the app does its own staff sign-in) |
| Jobs | twelve, [below](#scheduled-jobs) | Steps run in `loadout-site` |

Keep one replica of each. Uploads sit on one volume, some limits are held in process memory, and Slack spreads events over every open connection.

If the volume is shared between old and new pods during a rollout and cannot be, the rollout has to stop the old pod first. Which of these Orchard does is unverified.

### Probes

| Deployment | Liveness and readiness | Note |
| --- | --- | --- |
| `loadout-site` | `GET /api/health` on 3000 | Allow at least 60 seconds before the first failure counts; a release with a large migration needs more |
| `loadout-bot` | `GET /health` on 3000 | Answers only after the bot has connected to Slack |

`GET /api/health/ready` returns 200 only when the database answers, the applied migration names match the image, the auth and review-host names are present and the Docs load. Check it after every deploy and monitor it. **Do not use it as the readiness probe:** after a rollback the database holds newer migrations than the older image, so that image answers 503 for good while serving correctly. A probe on it would also take the public pages down whenever the database is briefly unreachable.

### Domains

| Placeholder | What it is | Decision |
| --- | --- | --- |
| `<PUBLIC_HOST>` | Homepage, Docs, participant platform, API | Owner. `loadout.dino.icu` serves Vercel today |
| `<REVIEW_HOST>` | Reviewer desk | Owner. A `review.` subdomain of the public host lets `SESSION_COOKIE_DOMAIN` cover both |

The ingress must pass the original `Host` header through (the app picks the review site by it) and append the caller to `X-Forwarded-For`. The app takes only the last entry. If another proxy such as a CDN is ever put in front of the ingress, every caller behind one edge shares a rate-limit bucket.

## Environment

Names only. Store **every** variable with Orchard's `secret` flag, as Pixl does; the "Secret" column says which ones are credentials or personal data and must never appear anywhere else. [`apps/landing/.env.example`](../../apps/landing/.env.example) and [`apps/bot/.env.example`](../../apps/bot/.env.example) are the source for what each one does.

### Required at start

| Name | Secret | Note |
| --- | --- | --- |
| `DATABASE_URL` | **secret** | The internal address of `loadout-db` |
| `HCA_CLIENT_ID` | | |
| `HCA_CLIENT_SECRET` | **secret** | |
| `HCA_REDIRECT_URI` | | `https://<PUBLIC_HOST>/api/auth/hackclub/callback` |
| `CRON_SECRET` | **secret** | Jobs read it from the deployment |
| `LOADOUT_REVIEW_HOST` | | Same as the build argument |
| `NEXT_PUBLIC_LOADOUT_SITE_URL` | | Same as the build argument |
| `LOADOUT_TRUST_PROXY` | | Exactly `true` |
| `LOADOUT_BAN_HASH_KEY` | **secret** | Required once `LOADOUT_ERASURE_JOB_ENABLED` is `1`: 32 characters or more, and it must never change |

### Needed for sign-in

`HCA_SCOPES` must be set (it includes `openid`). The start command only warns, as the Nest preflight does not require it, but sign-in stays unavailable without it in production.

### Site, optional

A feature whose names are unset stays off.

| Group | Names (**secret** ones in bold) |
| --- | --- |
| Runtime in this image | `PORT`, `LOADOUT_UPLOAD_DIR` (default `/data/uploads`), `LOADOUT_MIGRATE_ON_START`, `LOADOUT_CRON_BASE_URL` |
| Sessions and staff | `SESSION_COOKIE_DOMAIN`, `LOADOUT_SECURE_COOKIES`, **`LOADOUT_OWNER_EMAILS`**, **`LOADOUT_SECOND_PASS_EMAILS`**, **`LOADOUT_SUPERADMIN_BOOTSTRAP_SECRET`**, `LOADOUT_IMPERSONATION_ENABLED`, `LOADOUT_IMPERSONATION_WRITES`, `LOADOUT_IMPERSONATION_COOKIE_DOMAIN`, **`LOADOUT_MCP_CONFIRM_SECRET`** |
| Access gates | **`LOADOUT_PLATFORM_PASSWORD`**, **`LOADOUT_SPONSOR_PASSWORD`**, `LOADOUT_ADMISSION_REQUIRED`, **`LOADOUT_PILOT_COHORT_EMAILS`** |
| Personal data and erasure | **`LOADOUT_PII_KEY`**, **`LOADOUT_PII_PREVIOUS_KEY`**, `LOADOUT_HCA_ADDRESS`, `HCA_PKCE_ENABLED`, `LOADOUT_ERASURE_JOB_ENABLED`, `LOADOUT_ERASURE_GRACE_DAYS` |
| Uploads | `LOADOUT_UPLOADS`, `LOADOUT_PHOTO_RULE_FROM` |
| Public site | `LOADOUT_ALLOW_INDEXING`, `SITE_BASE_URL` |
| Bot and Slack | **`SERVICE_KEY_SLACK_BOT`**, `BOT_ADMIN_SLACK_IDS`, **`SLACK_BOT_TOKEN`**, `LOADOUT_BOT_DM_LIMITS`, `LOADOUT_TICKET_THREAD_SYNC`, `LOADOUT_SHOP_POSTS`, `LOADOUT_SHOP_CHANNEL_ID`, `LOADOUT_ORDER_ALERTS`, `LOADOUT_CHANNEL_INVITES`, `LOADOUT_REVIEW_VERDICT_POSTS`, `LOADOUT_REVIEW_CHANNEL_ID`, `LOADOUT_SHIP_ALERTS`, `LOADOUT_SHIP_ALERT_CHANNEL_ID`, `LOADOUT_REPORT_ALERTS`, `LOADOUT_REPORT_ALERT_CHANNEL_ID`, `LOADOUT_QUEUE_DIGEST_POSTS`, `LOADOUT_QUEUE_DIGEST_CHANNEL_ID`, `LOADOUT_REVIEW_ASSIGNMENT_REMINDERS` |
| Other services | **`SERVICE_KEY_REVIEWER`**, **`SERVICE_KEY_STATS_JOB`**, `LOADOUT_CODE_HOST_NOTICES`, **`LOADOUT_CODE_HOST_SECRET`**, `LOADOUT_CODE_HOST_CHANNEL_ID`, **`LOADOUT_GITHUB_TOKEN`** |
| Fraud checks | `LOADOUT_PRECHECK`, **`LOADOUT_PRECHECK_AI_KEY`**, `LOADOUT_PRECHECK_MODEL`, `LOADOUT_TELESCREEN_URL`, **`LOADOUT_TELESCREEN_KEY`**, **`LOADOUT_FRAUDY_KEY`**, `LOADOUT_FRAUDY_URL`, **`LOADOUT_FRAUD_WEBHOOK_SECRET`**, `LOADOUT_YSWS_ARCHIVE_URL` |
| Hackatime | `HACKATIME_BASE`, **`HACKATIME_API_TOKEN`**, `HACKATIME_LINK_ENABLED`, `HACKATIME_OAUTH_CLIENT_ID`, **`HACKATIME_OAUTH_CLIENT_SECRET`**, `HACKATIME_OAUTH_REDIRECT_URI`, `HACKATIME_OAUTH_AUTHORIZE_URL`, `HACKATIME_OAUTH_TOKEN_URL`, `HACKATIME_OAUTH_USERINFO_URL`, `HACKATIME_OAUTH_USER_ID_FIELD`, `HACKATIME_OAUTH_SCOPES`, `HACKATIME_OAUTH_PKCE`, `HACKATIME_OAUTH_REVOKE_URL`, `LOADOUT_HACKATIME_REVIEW_DETAIL`, `LOADOUT_LAPSE_HOSTS` |
| Program values | `LOADOUT_ERA_NAME`, `LOADOUT_ERA_STARTED_AT`, `LOADOUT_ERA_TARGET_POINTS`, `LOADOUT_SUBMISSION_DEADLINE`, `LOADOUT_ENDING_SCORE_START`, `LOADOUT_ENDING_SCORE_END`, `LOADOUT_CUSTOM_ORDERS_ENABLED` |
| Never on a real deployment | `LOADOUT_LOCAL_TEST_ACCOUNTS`, `LOADOUT_PREVIEW_ROLE`, `LOADOUT_REVIEWER_SAMPLES`, `LOADOUT_SAMPLE_STAFF`, `LOADOUT_SEED_DATABASE`, `LOADOUT_SEED_ALLOW_HOST` |

### Bot

| Name | Secret | Note |
| --- | --- | --- |
| `SLACK_BOT_TOKEN` | **secret** | Required |
| `SLACK_APP_TOKEN` | **secret** | Required (Socket Mode) |
| `DATABASE_URL` | **secret** | Required, the same database as the site |
| `SITE_BASE_URL` | | Required. `https://<PUBLIC_HOST>`, or the site's in-cluster address |
| `SERVICE_KEY_SLACK_BOT` | **secret** | Required, the same value as on the site |
| `ANTHROPIC_API_KEY` | **secret** | Optional |
| `BRAVE_SEARCH_KEY` | **secret** | Optional |

All other bot settings are optional and listed in the [bot README](../../apps/bot/README.md#environment).

## Scheduled jobs

Create one Job per row, matching what the Nest deploy installs. Each has one `app` step in `loadout-site`, concurrency policy `forbid`, a 300 second timeout, and this command:

```sh
node /app/apps/landing/scripts/container-cron.mjs <job>
```

| Job | Cron expression |
| --- | --- |
| `queue-health` | `*/10 * * * *` |
| `session-cleanup` | `17 * * * *` |
| `sponsor-cleanup` | `*/5 * * * *` |
| `rate-limit-cleanup` | `23 * * * *` |
| `stats-snapshot` | `5 */12 * * *` |
| `hackatime-sync` | `15 3 * * *` |
| `fraud-precheck` | `10,40 * * * *` |
| `fraud-robert-sync` | `25,55 * * * *` |
| `review-assignments` | `47 * * * *` |
| `auto-tidy` | `34 * * * *` |
| `airbridge-sync` | `52 * * * *` |
| `erasure` | `35 4 * * *` |

The list is in `apps/landing/scripts/orchard-cron-jobs.json`, and a test keeps it equal to `deploy-nest.sh`. `erasure` does nothing until `LOADOUT_ERASURE_JOB_ENABLED` is `1`. The Nest host runs these in its own local time; check which time zone Orchard Jobs use.

The command posts to `LOADOUT_CRON_BASE_URL`, or to `NEXT_PUBLIC_LOADOUT_SITE_URL` if that is unset. Setting `LOADOUT_CRON_BASE_URL` on the site deployment to its in-cluster address (`http://loadout-site.<namespace>.svc.cluster.local:3000`) keeps job traffic inside the cluster. A run fails when the answer is not 2xx. If Orchard runs an `app` step inside the live pod, `http://127.0.0.1:3000` works as the base.

## First deploy

Owner decisions and access come first: an Orchard account allowed to create resources, the two hosts, the image path, and whether this database is new or moves from another host.

1. Create the project and `loadout-db`. Turn on backups and confirm that a restore works.
2. If data moves from an existing host, restore it now, copy the upload folder, and carry over `LOADOUT_PII_KEY` and `LOADOUT_BAN_HASH_KEY` unchanged. The repository has no script for this.
3. Get the images in place ([how](#how-orchard-gets-the-image)).
4. Create the volume and `loadout-site` with the environment, the probes and one replica.
5. Start it. The log must show the migrations applied and the server ready. A list of missing names means step 4 is incomplete.
6. Check from inside the cluster or a port forward: `/api/health` is 200 and `/api/health/ready` is 200.
7. Point DNS at Orchard, create both ingresses with protection mode `none`, and confirm a certificate is issued.
8. Register `HCA_REDIRECT_URI` and run the [sign-in smoke](OPERATIONS.md#hack-club-auth-sign-in-smoke).
9. Check the homepage, a Docs page, and that `<REVIEW_HOST>` shows the reviewer site. A signed-out visitor gets 404 there.
10. Upload a picture, redeploy, and confirm it is still there. Until this passes, leave `LOADOUT_UPLOADS` unset.
11. Create the twelve Jobs, run each once, and read its log. Then turn off any other scheduler that uses the same database, including the Nest cron file.
12. Stop any other copy of the bot, then create `loadout-bot`. Its log ends with `"event":"started"`. Turn on the [platform switches](slack-bot-operations.md#deployment-order) afterwards.

While the Nest or Vercel site still runs, treat the two as separate deployments. Do not let two of them schedule jobs or serve sign-ins against one database.

## Update

Deploy the bot first when a change needs it ([deployment order](slack-bot-operations.md#deployment-order)), but never a bot that expects a newer schema than the site has applied. Deploy the new site image, watch the start log, then check `/api/health/ready`.

Before a release with a migration, take a database backup and confirm the previous image can run on the new schema (add first, remove in a later release).

## Rollback

1. Redeploy the previous image by its SHA tag (or the previous commit, if Orchard builds from GitHub). Do the same for the bot if it changed.
2. Check `/api/health` and the homepage. If the rolled-back release added a migration, `/api/health/ready` reports `migrations: pending` with 503. That is expected: **migrations are not reversed**, and the older image applies nothing and keeps serving.
3. If the older code cannot work with the newer schema, restore the backup taken before the release. That loses writes made since, so it is the owner's call. Uploaded files and keys are not in a database backup.

Do not delete the volume, the database or the deployment as a rollback step.

## Not verified

No Orchard resource has been created or called. Unverified on Orchard: both image paths, build arguments, volume support and its ownership, probes, rollout behaviour, Jobs and their time zone, ingress `Host` and `X-Forwarded-For` handling, internal service names, resource needs and backups. Unverified against real services: Hack Club Auth sign-in, Slack (the bot was started against a local stand-in), Hackatime and the fraud services. The images were built for `linux/amd64` only, and the workflow has not run on GitHub.
