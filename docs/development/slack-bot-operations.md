# Slack bot operations

**Internal.** How to set up and run `apps/bot`. The bot is [staging work](staging-posture.md): nothing here claims a live service. What the bot does is in [the behaviour spec](../../plans/proposals/slack-bot-spec.md); commands to run it and the full variable table are in [the bot README](../../apps/bot/README.md).

## Environment

Required to start: `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET`, `SITE_BASE_URL`, `SERVICE_KEY_SLACK_BOT`.

| Setting | Operating note |
| --- | --- |
| `SITE_BASE_URL` | The main site host for the bot service routes. |
| `SERVICE_KEY_SLACK_BOT` | The same value on the site and the bot, at least 32 characters. |
| `ADMIN_SLACK_IDS` (bot), `BOT_ADMIN_SLACK_IDS` (site) | Must hold the same list. |
| `ANTHROPIC_API_KEY`, `SAFEGUARD_LEAD_SLACK_IDS` | Both are needed for any model call. |
| `SAFEGUARD_CHANNEL_IDS` | Optional channel ids for screening ordinary messages. DMs and addressed messages are screened with an empty list. Carry forward any channels that previously needed screening for unattended messages. |
| `COMMUNITY_FACTS_ENABLED` | Defaults to `false`. Enables `/loadout-fact` for helpers and admins. Eligible additions still go through safeguarding. |
| `MEMORY_VIEW_ENABLED` | Defaults to `false`. Enables viewing historical facts and audited admin lookup. Self-deletion, opt-out and admin purge work with either setting. |
| `DOCS_ANSWERS_ENABLED` | Defaults to `false`. Docs answers in `/loadout-ask` and on new help desk questions. Questions then go to the model provider, so leave off until the owner turns it on. |
| `CALCULATORS_ENABLED` | Defaults to `false`. Turns on `/loadout-calc`. No model is called. |
| `TRACK_ADVISOR_ENABLED` | Defaults to `false`. Turns on `/loadout-advise`. Only matched technical words and published track text go to the model provider. |
| `DELETE_REACTION_EMOJI` | Empty is off. Helpers (admins included) may delete, and only bot messages outside the help channel. The pixel avatar has a separate delete button for the requester. |
| `WELCOME_ENABLED`, `WELCOME_CHANNEL_ID` | Leave off until the owner approves the welcome wording (a placeholder is in `apps/bot/src/modules/welcome/rules.ts`). |
| `LOG_CHANNEL_ID` | The staff log channel. Empty is off. The bot tries to join this channel at startup. A private channel cannot be joined that way, so invite the bot to it. |
| `RECAP_CHANNEL_IDS` | Leave empty unless the owner turns it on. Each listed channel needs the bot invited. A private channel needs `groups:history` and `message.groups`. Needs the model key and a safeguarding lead. |
| `SUMMARY_CHANNEL_IDS` | Leave empty until the owner approves the summary limits, notes and 60-day retention. The bot must be invited to each channel (a private channel needs `groups:history` and `message.groups`). Needs the model key and a safeguarding lead. Never the help channel. Commands are `<NAME>:compact`, `<NAME>:yesterday` and, for admins, `<NAME>:compact delete`. The 00:05 Berlin daily run stores the previous day for each listed channel and posts nothing. |
| `STYLE_TRAINING_CHANNEL_ID` | Leave empty unless the owner turns it on, and the owner names the channel. The bot must be invited there (a private channel needs `groups:history` and `message.groups`). Needs the model key and a safeguarding lead. Never the help channel. Training is in memory: a restart turns it off, so tell the admins after any restart. Admins start it with `<NAME>:train start` and stop with `<NAME>:train stop clear` if the notes should go. |
| `SILENCED_CHANNEL_IDS` | Empty is off. Leave empty unless the owner names a channel to be quiet. Startup refuses a listed channel that is also the help, training or avatar channel. A silenced channel still gets outbox posts, the safeguarding screen and its private replies (see the bot README). |
| `REVIEW_CHANNEL_ID` | Empty is off. Recap and summary requests are quiet here. A Slack mention addresses the safeguarding listener. Never the help, training or avatar channel: startup refuses an overlap. |
| `INVITE_MAIN_CHANNEL_ID` | Empty is off. The channel that `channel-invite:main` items invite a person to. Needs the invite scopes, which are unverified (see Slack app). Set it before `LOADOUT_CHANNEL_INVITES` is turned on. |

These are set on the site (`apps/landing`), not the bot, and are off unless the value is exactly `on`. Deploy the bot before turning on any switch below: an older bot does not route the `channel-post:`, `ticket-resolved:` or `channel-invite:` kinds, and the older `orders` command kept preferences in memory only.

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

- Endpoint for events, interactivity and commands: `https://<host>/slack/events`. Health check: `GET /health`.
- Scopes and event subscriptions: [bot README](../../apps/bot/README.md#slack-app-setup). `message.channels` is not only for the help channel: safeguarding, the "thx" rule, recap and daily summary read messages from other public channels the bot is in.
- Slash commands: register all 18 in [spec section 7](../../plans/proposals/slack-bot-spec.md#7-slash-commands) (`/loadout-fact` included; it is one command with three subcommands). Turn on "Escape channels, users, and links" so helper commands receive member ids.
- Wave 3 scope: `files:write` is new, for the pixel avatar (`files.uploadV2` posts its picture and `files.delete` removes it when asked). Its member lookup also uses `users:read`, which the bot already has. The spec names `files:read` as well, but the code never reads a file back, so it is not requested; confirm in Slack's method docs before adding it. The pixel avatar's delete button uses interactivity, which is already on.
- Channel invites (W3.7): `channels:write.invites` and `groups:write.invites`. **Unverified:** these are the names as Slack's `conversations.invite` page gives them. That page does not say which covers public and which private channels, and neither has been checked against the app's scope list. Confirm both before turning on `LOADOUT_CHANNEL_INVITES`.

## Safeguarding lead setup

Set this up before builders can reach the bot. The listener screens direct messages, addressed messages and listed channels independently of the model gate. Help questions, non-helper help replies and eligible fact additions have dedicated screens. Recap, summary and training screen their inputs. Site outbox DMs are escaped for Slack delivery. Behaviour is in [spec section 15](../../plans/proposals/slack-bot-spec.md#15-safeguarding).

- [ ] The owner has named the lead or leads, preferably at least two adults so one absence does not leave nobody, and each has agreed to receive alerts.
- [ ] Their member ids are in `SAFEGUARD_LEAD_SLACK_IDS`.
- [ ] The owner and the leads have read the private reply in `SAFEGUARD_REPLY` in [`safeguard.ts`](../../apps/bot/src/modules/safety/safeguard.ts) and are content with it. **Nothing enforces this:** startup and the model gate check only the lead list.
- [ ] A test hit in a private test setup reaches each lead and sends the private reply.
- [ ] Someone watches the logs for `safeguard.no_lead_configured`, `safeguard.no_lead_reached`, `safeguard.private_reply_failed` and `safeguard.lead_alert_failed`.
- [ ] Leads know that repeat alerts are grouped and that the screen can miss messages.

## What the owner must still supply

The safeguarding items above, a host for the bot, the Slack app and its tokens, the model key, and the channel ids. Open decisions are listed in [spec section 17](../../plans/proposals/slack-bot-spec.md#17-status-deferred-and-open).

Stored community facts, tone notes and personal memory no longer influence generated replies. Personal facts are historical data and still expire through the retention job.

The daily channel summary (W2.6) stays off until the owner approves its limits (the 5000-message cap, four parts, the 10-minute cooldown, the 30-minute retry and the 60-an-hour lane ceiling), its two notes and the 60-day retention. Do not set `SUMMARY_CHANNEL_IDS` before that approval.

## Deployment order

The repository has no deployment workflow for `apps/bot`, so its hosting is not defined yet.

1. Apply the site's database migrations.
2. Set the service key and admin list in the site's environment.
3. Deploy the site (`apps/landing`) with the bot service routes.
4. Start the bot.
5. Turn on the platform switches in the environment table after the bot is running with support for their outbox kinds. Each switch takes the exact value `on`. The bot's own switches (`INVITE_MAIN_CHANNEL_ID`, `REVIEW_CHANNEL_ID`, `SILENCED_CHANNEL_IDS`) are set in the bot's environment at step 4. `DOCS_ANSWERS_ENABLED`, `CALCULATORS_ENABLED` and `TRACK_ADVISOR_ENABLED` also need the site from step 3 to serve `/docs/sitemap.xml`; Docs answers also use `/api/internal/bot/qa`.

The Nest deploy script ([`deploy-nest.sh`](../../apps/landing/scripts/deploy-nest.sh)) runs `prisma migrate deploy` before replacing the app. It runs only when `NEST_DEPLOY_ENABLED` is set for the repository. The repository does not show migrations being applied on any other host, so apply them there by hand.

Limits, the token budget and alert grouping are held in each process's memory, so a second instance would not share them. Whether two instances would deliver outbox items twice has not been checked.

## Retention job

The site's `session-cleanup` job deletes answer-cache rows past 90 days, per-person memory facts 180 days after their last update, and daily channel summaries 60 days after their day ([spec section 11](../../plans/proposals/slack-bot-spec.md#11-data-kept-for-the-bot)).

- Sent outbox rows are swept after seven days, so code host delivery deduplication lasts only while its sent row is retained. Sent channel invites are kept to deduplicate by person and channel. Failed rows are kept for queue health, which excludes cancelled rows.
- The Nest deploy script schedules it hourly, only when `CRON_SECRET` is set. On another host, schedule an authenticated call to `/api/cron/session-cleanup`.
- Each sweep runs even if another fails, and the run then fails with an error name of the form `CleanupFailed:<step,step>`. A failed run stores no counts.

## Not verified

Live Slack behaviour (events, scopes, DMs, message links), real model calls, whether `auth.test` returns `bot_id`, and any hosted deployment of the bot or its database. For the staff features specifically: whether a `reaction_added` event for a bot post carries the bot's user id as `item_user`; whether the `users:read`, `channels:read` and `channels:join` scopes are enough for the welcome check, the ship log name and the log channel join; and whether a member who leaves within the 10 second welcome settle is still welcomed (the bot does not watch for leaves). The recap's history reads (`channels:history` for public channels, `groups:history` for private ones) and its thread replies have not been checked against a live workspace. The same holds for the daily summary's paged reads, its thread replies and the 00:05 Berlin run, including the clock-change days. The pixel avatar has not been checked live either: `files.uploadV2` and `files.delete` under `files:write`; the `users.info` fields it reads (`team_id`, `deleted`, `is_restricted`, `is_ultra_restricted`, `is_stranger`, `profile.image_512`, `profile.is_custom_image`, which the lookup needs to be exactly true before it uses a picture); whether `avatars.slack-edge.com` and `ca.slack-edge.com` serve the profile pictures Slack returns, which the host list depends on; whether a block action on an ephemeral note carries its `channel`; and the `missing_scope` and `not_in_channel` codes the private replies name. Channel posts have not been delivered to a real workspace, and the code host route has not received a real GitHub delivery. For the platform outbox: the invite scopes `channels:write.invites` and `groups:write.invites`, and the invite error codes (these six permanent refusals are final: `user_not_found`, `user_is_restricted`, `cant_invite_self`, `missing_scope`, `not_in_channel` and `channel_not_found`; others such as `cant_invite` and `no_permission` are retried); the ticket-resolved post; the silence rules; the `orders` words and the `fulfiller-alerts` route; and the seven-day outbox deletion. None of these has been run in a live workspace or on a deployed site. Docs answers, the calculators and the track advisor have not been run against a live workspace, a deployed site or a real model either.