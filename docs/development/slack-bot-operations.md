# Slack bot operations

**Internal.** How to set up and run `apps/bot`. The bot is [staging work](staging-posture.md): nothing here claims a live service. The bot's behaviour, its command limits and the full variable table are in [the bot README](../../apps/bot/README.md).

## Environment

The bot's variables, defaults, required flags and Slack scopes are in the [bot README environment section](../../apps/bot/README.md#environment). This page does not repeat them. Two values are shared with the site:

- `DATABASE_URL` points the bot at the same Postgres database as the site. The bot reads and writes its own tables there (tickets, helpers, jobs, the answer cache, community facts, memory and consent, tone notes and opt-outs, summaries and its audit lines); the site's Prisma migrations own the schema.
- `SERVICE_KEY_SLACK_BOT` is the same value on the site and the bot, at least 32 characters. The bot now uses it only for the platform's views: a person's levels, hours and Ore, their ships, the outbox and the fulfiller alert setting.

The bot checks admin-only writes against its own `ADMIN_SLACK_IDS`. The site's `BOT_ADMIN_SLACK_IDS` still governs the site's own internal bot routes, which the bot no longer calls for its tables.

The switches in the site table below are set on `apps/landing`, not the bot. Each is off unless its value is exactly `on`. Deploy the bot before turning on any of them: an older bot does not route the `channel-post:`, `ticket-resolved:` or `channel-invite:` kinds, and the older `orders` command kept preferences in memory only.

| Site setting | Operating note |
| --- | --- |
| `LOADOUT_CODE_HOST_NOTICES`, `LOADOUT_CODE_HOST_SECRET`, `LOADOUT_CODE_HOST_CHANNEL_ID` | In GitHub, add a webhook to `https://<site>/api/code-host` with content type `application/json`, the same secret (at least 16 characters), and push and pull request events. Invite the bot to the channel. Commit subjects and pull request titles are written by contributors. |
| `LOADOUT_REVIEW_VERDICT_POSTS`, `LOADOUT_REVIEW_CHANNEL_ID` | One post for each final approval. Invite the bot to the channel. Leave off until the owner names the channel. |
| `LOADOUT_BOT_DM_LIMITS` | Holds back direct messages over 5 a minute for one person, 60 a minute overall or 1000 a day. |
| `LOADOUT_TICKET_THREAD_SYNC` | Off unless exactly `on`. A ticket resolved on the reviewer dashboard adds a resolved line and a Reopen button to its Slack thread (the outbox kind `ticket-resolved:<ticketId>`). The site hands off a notice only if the ticket is still closed and the notice matches its current closure. |
| `LOADOUT_SHOP_POSTS`, `LOADOUT_SHOP_CHANNEL_ID` | Off unless `LOADOUT_SHOP_POSTS` is exactly `on`. A line in the shop channel when the seed adds, retires or changes an item, including changes to limited availability. Concurrent seeds report a change once. The channel id is a `C` or `G` Slack id, and the bot must be in that channel. |
| `LOADOUT_ORDER_ALERTS` | Off unless exactly `on`. Queues a direct message to each fulfiller who turned alerts on when an order is placed: order number, items and time only. The site rechecks fulfiller status, opt-in, ban status and Slack id at claim time. A failed send is final. The fulfiller's `orders on` is stored on the site whatever this says. Deploy the new bot to use the saved setting. |
| `LOADOUT_CHANNEL_INVITES` | Off unless exactly `on`. Queues an invite to the main channel when a Slack id is first stored, and to the review channel on a person's first submitted ship. Needs `INVITE_MAIN_CHANNEL_ID` and `REVIEW_CHANNEL_ID` set on the bot and the invite scopes confirmed. The site cancels an invite if the person is gone, banned or no longer holds the queued Slack id. The review backfill covers everyone who has submitted a project, whether or not it has been reviewed. The backfill reports counts by default and shows Slack ids only with `--list`. With `--apply` it can requeue eligible invites that failed permanently or were cancelled. The switch must be on to apply. |

Refused and failed helper changes and reaction deletions are written to the site's `audit` route; the site records successful helper changes itself. These rows follow the site's audit retention (365 days).

Refused and failed community-fact changes (`/loadout-fact`) are recorded as `fact_added` and `fact_removed`, without the fact text. Successful fact changes are recorded by the platform itself.

Per-person memory writes `memory_lookup` for a refused or failed admin lookup, and `memory_purged` for each admin purge (done, refused or failed), with the person's id as the target and the admin's reason. A successful lookup is recorded by the platform's own view row, so the bot writes nothing else for it. Deploy the platform's audit route before enabling admin lookup.

Style training writes `training_started` and `training_stopped` for each start and stop, and for a refused admin attempt at either (not admin, or not in the training channel), with no message text. Deploy the platform's audit route before turning training on: a bot ahead of it logs `audit_write_failed` for these and carries on, so the start is still made, but the record is missing.

Summaries write `summaries_deleted` for a refused or failed admin delete of stored summaries (a non-admin, a platform refusal, or another error), with the actor and a reason code and never summary text, a channel name or a target. The platform records successful deletes itself. Deploy the platform's audit route before turning summaries on: a bot ahead of it logs `audit_write_failed` for these and carries on.

## Slack app

- Socket Mode is on, with an app-level token (`connections:write`) as `SLACK_APP_TOKEN`. Events, interactivity and commands arrive over that connection, so the app has no request URLs and the bot needs no public address or ingress. Probes on `PORT`: `GET /health` for liveness (503 once Slack has been gone for five minutes) and `GET /ready` for readiness (200 only while connected).
- Conversation reads the last messages of a thread or channel with `channels:history`, `groups:history` and `im:history`, names authors with `users:read`, and reacts to the thread mute words with `reactions:write`. The bot already has each of these.
- Scopes and event subscriptions: [bot README](../../apps/bot/README.md#slack-app-setup). `message.channels` is not only for the help channel: the "thx" rule, recap and daily summary read messages from other public channels the bot is in.
- Slash commands: register every command the [bot README](../../apps/bot/README.md) lists (`/loadout-fact` included; it is one command with three subcommands). Turn on "Escape channels, users, and links" so helper commands receive member ids.
- Wave 3 scope: `files:write` is new, for the pixel avatar (`files.uploadV2` posts its picture and `files.delete` removes it when asked). Its member lookup also uses `users:read`, which the bot already has. The spec names `files:read` as well, but the code never reads a file back, so it is not requested; confirm in Slack's method docs before adding it. The pixel avatar's delete button uses interactivity, which is already on.
- Channel invites (W3.7): `channels:write.invites` and `groups:write.invites`. **Unverified:** these are the names as Slack's `conversations.invite` page gives them. That page does not say which covers public and which private channels, and neither has been checked against the app's scope list. Confirm both before turning on `LOADOUT_CHANNEL_INVITES`.


## Deployment order

The repository has no deployment workflow or container image for `apps/bot`. It is meant to run like Pixl's bot: one Bun process on a Kubernetes cluster, connecting out to Slack over Socket Mode and to the shared Postgres database, with no ingress. That hosting is not set up in this repository.

1. Apply the site's database migrations.
2. Set the service key in the site's environment.
3. Deploy the site (`apps/landing`) with the bot service routes (the platform views).
4. Turn on Socket Mode in the Slack app, make the app-level token, and remove the old request URLs.
5. Start the bot with `SLACK_APP_TOKEN` and `DATABASE_URL` set.
6. Turn on the platform switches in the environment table after the bot is running with support for their outbox kinds. Each switch takes the exact value `on`. The bot's own switches (`INVITE_MAIN_CHANNEL_ID`, `REVIEW_CHANNEL_ID`, `SILENCED_CHANNEL_IDS`) are set in the bot's environment at step 5. `DOCS_ANSWERS_ENABLED`, `CALCULATORS_ENABLED` and `TRACK_ADVISOR_ENABLED` are on by default and need the site from step 3 to serve `/docs/sitemap.xml`.

The Nest deploy script ([`deploy-nest.sh`](../../apps/landing/scripts/deploy-nest.sh)) runs `prisma migrate deploy` before replacing the app. It runs only when `NEST_DEPLOY_ENABLED` is set for the repository. The repository does not show migrations being applied on any other host, so apply them there by hand.

Limits, the token budget, alert grouping, the conversation batches, the join-in cooldowns and the thread mutes are held in each process's memory, so a second instance would not share them. Socket Mode also spreads events across every open connection, so run one instance. Whether two instances would deliver outbox items twice has not been checked.

## Retention job

The site's `session-cleanup` job deletes answer-cache rows past 90 days, per-person memory facts 180 days after their last update, and daily channel summaries 60 days after their day (see `QA_RETENTION_DAYS` in `apps/landing/lib/platform/bot/qa.ts`, `MEMORY_RETENTION_DAYS` in `apps/landing/lib/platform/bot/memory.ts`, and the sweep in `apps/landing/lib/platform/jobs/jobs/session-cleanup.ts`).

- Sent outbox rows are swept after seven days, so code host delivery deduplication lasts only while its sent row is retained. Sent channel invites are kept to deduplicate by person and channel. Failed rows are kept for queue health, which excludes cancelled rows.
- The Nest deploy script schedules it hourly, only when `CRON_SECRET` is set. On another host, schedule an authenticated call to `/api/cron/session-cleanup`.
- Each sweep runs even if another fails, and the run then fails with an error name of the form `CleanupFailed:<step,step>`. A failed run stores no counts.

## Not verified

Live Slack behaviour (Socket Mode, events, scopes, DMs, message links), conversation and joining in, learning about people, the joke, roast and slang commands and the outside services they call, web search, the public welcome, real model calls, the bot's direct database access against a hosted database, whether `auth.test` returns `bot_id`, and any hosted deployment of the bot or its database. For the staff features specifically: whether a `reaction_added` event for a bot post carries the bot's user id as `item_user`; whether the `users:read`, `channels:read` and `channels:join` scopes are enough for the welcome check, the ship log name and the log channel join; and whether a member who leaves within the 10 second welcome settle is still welcomed (the bot does not watch for leaves). The recap's history reads (`channels:history` for public channels, `groups:history` for private ones) and its thread replies have not been checked against a live workspace. The same holds for the daily summary's paged reads, its thread replies and the 00:05 Berlin run, including the clock-change days. The pixel avatar has not been checked live either: `files.uploadV2` and `files.delete` under `files:write`; the `users.info` fields it reads (`team_id`, `deleted`, `is_restricted`, `is_ultra_restricted`, `is_stranger`, `profile.image_512`, `profile.is_custom_image`, which the lookup needs to be exactly true before it uses a picture); whether `avatars.slack-edge.com` and `ca.slack-edge.com` serve the profile pictures Slack returns, which the host list depends on; whether a block action on an ephemeral note carries its `channel`; and the `missing_scope` and `not_in_channel` codes the private replies name. Channel posts have not been delivered to a real workspace, and the code host route has not received a real GitHub delivery. For the platform outbox: the invite scopes `channels:write.invites` and `groups:write.invites`, and the invite error codes (these six permanent refusals are final: `user_not_found`, `user_is_restricted`, `cant_invite_self`, `missing_scope`, `not_in_channel` and `channel_not_found`; others such as `cant_invite` and `no_permission` are retried); the ticket-resolved post; the silence rules; the `orders` words and the `fulfiller-alerts` route; and the seven-day outbox deletion. None of these has been run in a live workspace or on a deployed site. Docs answers, the calculators and the track advisor have not been run against a live workspace, a deployed site or a real model either.
